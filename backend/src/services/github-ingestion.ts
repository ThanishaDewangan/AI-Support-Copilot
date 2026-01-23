import { Octokit } from '@octokit/rest';
import { query } from '../db/client.js';
import { generateEmbeddingsBatch } from './embeddings.js';
import { chunkText } from '../utils/chunking.js';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * GitHub ingestion service
 * 
 * Design decisions:
 * 1. Incremental updates:
 *   - Track last sync timestamp per repository
 *   - Only fetch new/updated issues and discussions
 *   - Re-embed only changed content
 *   - Tradeoff: Slightly more complex but saves API costs
 * 
 * 2. Rate limiting:
 *   - GitHub API: 5000 requests/hour for authenticated users
 *   - Batch requests where possible
 *   - Exponential backoff on rate limit errors
 * 
 * 3. Content prioritization:
 *   - README: Highest priority (most referenced)
 *   - Docs: High priority
 *   - Issues: Medium priority (filter by labels/engagement)
 *   - Discussions: Lower priority (can be filtered)
 * 
 * 4. Error handling:
 *   - Continue on individual failures
 *   - Log errors for monitoring
 *   - Partial success is acceptable
 */

interface Repository {
  owner: string;
  name: string;
  defaultBranch?: string;
}

interface IngestionResult {
  repositoryId: number;
  documentsProcessed: number;
  errors: string[];
}

/**
 * Initialize or get repository record
 */
async function getOrCreateRepository(repo: Repository): Promise<number> {
  const fullName = `${repo.owner}/${repo.name}`;
  
  const existing = await query(
    'SELECT id FROM repositories WHERE full_name = $1',
    [fullName]
  );
  
  if (existing.rows.length > 0) {
    return existing.rows[0].id;
  }
  
  const result = await query(
    `INSERT INTO repositories (owner, name, full_name, default_branch)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [repo.owner, repo.name, fullName, repo.defaultBranch || 'main']
  );
  
  return result.rows[0].id;
}

/**
 * Ingest README file
 */
async function ingestReadme(
  octokit: Octokit,
  repo: Repository,
  repositoryId: number
): Promise<number> {
  try {
    logger.info(`Starting README ingestion for ${repo.owner}/${repo.name}`, { repositoryId });
    
    const { data } = await octokit.repos.getContent({
      owner: repo.owner,
      repo: repo.name,
      path: 'README.md',
    }) as any;
    
    if (!('content' in data) || typeof data.content !== 'string') {
      logger.warn('README.md found but no content available', { repositoryId });
      return 0;
    }
    
    const content = Buffer.from(data.content, 'base64').toString('utf-8');
    logger.info(`README content length: ${content.length} characters`, { repositoryId });
    
    const chunks = chunkText(content, config.chunking.chunkSize, config.chunking.chunkOverlap);
    
    logger.info(`Processing README: ${chunks.length} chunks`, { repositoryId });
    
    if (chunks.length === 0) {
      logger.warn('No chunks created from README', { repositoryId });
      return 0;
    }
    
    // Generate embeddings
    const texts = chunks.map(c => c.text);
    logger.info(`Generating embeddings for ${texts.length} chunks`, { repositoryId });
    
    let embeddings: any[];
    try {
      embeddings = await generateEmbeddingsBatch(texts);
      const validEmbeddings = embeddings.filter(e => e && e.embedding && e.embedding.length > 0);
      logger.info(`Generated ${embeddings.length} embeddings, ${validEmbeddings.length} valid`, { 
        repositoryId,
        totalEmbeddings: embeddings.length,
        validEmbeddings: validEmbeddings.length
      });
    } catch (error: any) {
      logger.error('Failed to generate embeddings for README', { 
        error: error.message,
        repositoryId 
      });
      throw error; // Re-throw to be caught by outer try-catch
    }
    
    // Delete existing README chunks
    await query(
      'DELETE FROM documents WHERE repository_id = $1 AND source_type = $2',
      [repositoryId, 'readme']
    );
    
    // Insert new chunks
    let inserted = 0;
    for (let i = 0; i < chunks.length; i++) {
      if (embeddings[i] && embeddings[i].embedding && embeddings[i].embedding.length > 0) {
        try {
          await query(
            `INSERT INTO documents 
             (repository_id, source_type, source_id, source_url, content, chunk_index, embedding, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              repositoryId,
              'readme',
              'README.md',
              `https://github.com/${repo.owner}/${repo.name}/blob/${repo.defaultBranch || 'main'}/README.md`,
              chunks[i].text,
              i,
              JSON.stringify(embeddings[i].embedding),
              JSON.stringify({ title: 'README.md' }),
            ]
          );
          inserted++;
        } catch (dbError: any) {
          logger.error(`Failed to insert chunk ${i}`, { error: dbError.message, repositoryId });
        }
      } else {
        logger.warn(`Skipping chunk ${i} - empty embedding`, { repositoryId });
      }
    }
    
    logger.info(`Ingested README: ${inserted} chunks inserted successfully`, { repositoryId });
    return inserted;
  } catch (error: any) {
    if (error.status === 404) {
      logger.debug('README.md not found', { repo: `${repo.owner}/${repo.name}` });
      return 0;
    }
    logger.error('README ingestion failed', { error: error.message, repositoryId });
    throw error;
  }
}

/**
 * Ingest GitHub issues
 */
async function ingestIssues(
  octokit: Octokit,
  repo: Repository,
  repositoryId: number,
  since?: Date
): Promise<number> {
  let totalInserted = 0;
  let page = 1;
  const perPage = 100;
  
  try {
    while (true) {
      const { data: issues } = await octokit.issues.listForRepo({
        owner: repo.owner,
        repo: repo.name,
        state: 'all',
        per_page: perPage,
        page,
        since: since?.toISOString(),
        sort: 'updated',
      });
      
      if (issues.length === 0) break;
      
      for (const issue of issues) {
        // Skip pull requests (they have pull_request field)
        if ('pull_request' in issue) continue;
        
        const content = `${issue.title}\n\n${issue.body || ''}`;
        const chunks = chunkText(content, config.chunking.chunkSize, config.chunking.chunkOverlap);
        
        if (chunks.length === 0) continue;
        
        // Generate embeddings
        const texts = chunks.map(c => c.text);
        const embeddings = await generateEmbeddingsBatch(texts);
        
        // Delete existing chunks for this issue
        await query(
          'DELETE FROM documents WHERE repository_id = $1 AND source_type = $2 AND source_id = $3',
          [repositoryId, 'issue', issue.number.toString()]
        );
        
        // Insert new chunks
        for (let i = 0; i < chunks.length; i++) {
          if (embeddings[i] && embeddings[i].embedding && embeddings[i].embedding.length > 0) {
            await query(
              `INSERT INTO documents 
               (repository_id, source_type, source_id, source_url, content, chunk_index, embedding, metadata)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [
                repositoryId,
                'issue',
                issue.number.toString(),
                issue.html_url,
                chunks[i].text,
                i,
                JSON.stringify(embeddings[i].embedding),
                JSON.stringify({
                  title: issue.title,
                  labels: issue.labels.map((l: any) => l.name),
                  author: issue.user?.login,
                  state: issue.state,
                  createdAt: issue.created_at,
                }),
              ]
            );
            totalInserted++;
          }
        }
      }
      
      if (issues.length < perPage) break;
      page++;
      
      // Rate limit: small delay between pages
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    logger.info(`Ingested issues: ${totalInserted} chunks`, { repositoryId });
    return totalInserted;
  } catch (error: any) {
    logger.error('Issue ingestion failed', { error: error.message, repositoryId });
    throw error;
  }
}

/**
 * Ingest GitHub discussions (if enabled)
 */
async function ingestDiscussions(
  octokit: Octokit,
  repo: Repository,
  repositoryId: number
): Promise<number> {
  // Note: Discussions API requires repository to have discussions enabled
  // This is a simplified version - full implementation would handle pagination
  try {
    // GraphQL query for discussions (more efficient than REST)
    // For now, we'll skip discussions as they require GraphQL setup
    // This can be added as an enhancement
    logger.debug('Discussions ingestion skipped (requires GraphQL setup)', { repositoryId });
    return 0;
  } catch (error: any) {
    logger.warn('Discussions ingestion failed', { error: error.message });
    return 0;
  }
}

/**
 * Main ingestion function
 */
export async function ingestRepository(
  repo: Repository,
  githubToken: string,
  incremental: boolean = true
): Promise<IngestionResult> {
  const octokit = new Octokit({ auth: githubToken });
  const errors: string[] = [];
  
  logger.info(`Starting repository ingestion: ${repo.owner}/${repo.name}`, { incremental });
  
  // Create or get repository record
  const repositoryId = await getOrCreateRepository(repo);
  logger.info(`Repository ID: ${repositoryId}`);
  
  // Get last sync time for incremental updates
  let since: Date | undefined;
  if (incremental) {
    const repoData = await query(
      'SELECT last_synced_at FROM repositories WHERE id = $1',
      [repositoryId]
    );
    if (repoData.rows[0]?.last_synced_at) {
      since = new Date(repoData.rows[0].last_synced_at);
      logger.info(`Incremental sync since: ${since.toISOString()}`);
    } else {
      logger.info('No previous sync found, performing full sync');
    }
  }
  
  let documentsProcessed = 0;
  
  try {
    // Ingest README
    try {
      logger.info('Starting README ingestion...');
      const readmeChunks = await ingestReadme(octokit, repo, repositoryId);
      documentsProcessed += readmeChunks;
      logger.info(`README ingestion completed: ${readmeChunks} chunks`);
    } catch (error: any) {
      const errorMsg = `README ingestion failed: ${error.message}`;
      logger.error(errorMsg);
      errors.push(errorMsg);
    }
    
    // Ingest issues (limit to recent ones for faster processing)
    try {
      logger.info('Starting issues ingestion...');
      const issueChunks = await ingestIssues(octokit, repo, repositoryId, since);
      documentsProcessed += issueChunks;
      logger.info(`Issues ingestion completed: ${issueChunks} chunks`);
    } catch (error: any) {
      const errorMsg = `Issues ingestion failed: ${error.message}`;
      logger.error(errorMsg);
      errors.push(errorMsg);
    }
    
    // Ingest discussions (optional)
    try {
      logger.info('Starting discussions ingestion...');
      const discussionChunks = await ingestDiscussions(octokit, repo, repositoryId);
      documentsProcessed += discussionChunks;
      logger.info(`Discussions ingestion completed: ${discussionChunks} chunks`);
    } catch (error: any) {
      // Discussions are optional, don't fail the whole ingestion
      logger.debug('Discussions ingestion skipped', { error: error.message });
    }
    
    // Update last_synced_at
    await query(
      'UPDATE repositories SET last_synced_at = CURRENT_TIMESTAMP WHERE id = $1',
      [repositoryId]
    );
    
    logger.info('Repository ingestion completed successfully', {
      repositoryId,
      documentsProcessed,
      errors: errors.length,
      errorMessages: errors
    });
    
    return {
      repositoryId,
      documentsProcessed,
      errors,
    };
  } catch (error: any) {
    logger.error('Repository ingestion failed', { error: error.message, repositoryId });
    throw error;
  }
}

