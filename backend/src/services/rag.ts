import axios from 'axios';
import { query } from '../db/client.js';
import { generateEmbedding, cosineSimilarity } from './embeddings.js';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * RAG (Retrieval-Augmented Generation) Service
 * 
 * Using Groq (FREE) for LLM generation
 * - Fast inference, free tier available
 * - Models: llama-3.1-70b-versatile, mixtral-8x7b-32768
 */

interface RetrievedDocument {
  id: number;
  content: string;
  sourceType: string;
  sourceId: string;
  sourceUrl: string;
  metadata: any;
  similarity: number;
}

interface RAGResponse {
  answer: string;
  sources: Array<{
    id: number;
    sourceType: string;
    sourceId: string;
    sourceUrl: string;
    title?: string;
    similarity: number;
  }>;
  modelVersion: string;
  tokenCount: number;
  latencyMs: number;
}

/**
 * Retrieve relevant documents using vector similarity search
 */
async function retrieveDocuments(
  queryEmbedding: number[],
  repositoryId: number,
  topK: number = config.rag.topK
): Promise<RetrievedDocument[]> {
  const embeddingStr = JSON.stringify(queryEmbedding);
  
  // Use pgvector cosine similarity operator
  const result = await query(
    `SELECT 
      id, content, source_type, source_id, source_url, metadata,
      1 - (embedding <=> $1::vector) as similarity
     FROM documents
     WHERE repository_id = $2
       AND embedding IS NOT NULL
       AND 1 - (embedding <=> $1::vector) >= $3
     ORDER BY embedding <=> $1::vector
     LIMIT $4`,
    [embeddingStr, repositoryId, config.rag.similarityThreshold, topK]
  );
  
  return result.rows.map(row => ({
    id: row.id,
    content: row.content,
    sourceType: row.source_type,
    sourceId: row.source_id,
    sourceUrl: row.source_url,
    metadata: row.metadata || {},
    similarity: parseFloat(row.similarity),
  }));
}

/**
 * Assemble context from retrieved documents
 */
function assembleContext(documents: RetrievedDocument[]): string {
  const contextParts: string[] = [];
  let totalLength = 0;
  
  for (const doc of documents) {
    const sourceLabel = doc.sourceType === 'readme' 
      ? 'README.md'
      : doc.sourceType === 'issue'
      ? `Issue #${doc.sourceId}`
      : doc.sourceType === 'discussion'
      ? `Discussion #${doc.sourceId}`
      : doc.sourceId;
    
    const docText = `[Source: ${sourceLabel}]\n${doc.content}`;
    
    if (totalLength + docText.length > config.rag.maxContextLength) {
      break;
    }
    
    contextParts.push(docText);
    totalLength += docText.length;
  }
  
  return contextParts.join('\n\n---\n\n');
}

/**
 * Get prompt variant for A/B testing
 */
async function getPromptVariant(userId?: string): Promise<{
  name: string;
  promptTemplate: string;
  systemPrompt: string;
}> {
  if (!config.features.enableABTesting) {
    const result = await query(
      'SELECT name, prompt_template, system_prompt FROM ab_test_variants WHERE name = $1',
      ['v1']
    );
    return result.rows[0] || {
      name: 'v1',
      promptTemplate: 'Context:\n{{context}}\n\nQuestion: {{question}}\n\nAnswer:',
      systemPrompt: 'You are an AI support copilot for developer communities.',
    };
  }
  
  const variant = userId ? (parseInt(userId) % 2 === 0 ? 'v1' : 'v2') : 'v1';
  
  const result = await query(
    'SELECT name, prompt_template, system_prompt FROM ab_test_variants WHERE name = $1',
    [variant]
  );
  
  return result.rows[0] || {
    name: 'v1',
    promptTemplate: 'Context:\n{{context}}\n\nQuestion: {{question}}\n\nAnswer:',
    systemPrompt: 'You are an AI support copilot for developer communities.',
  };
}

/**
 * Generate answer using Groq (FREE)
 */
async function generateAnswerGroq(
  systemPrompt: string,
  userPrompt: string
): Promise<{ answer: string; tokenCount: number }> {
  try {
    const response = await axios.post(
      `${config.groq.baseURL}/chat/completions`,
      {
        model: config.groq.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: config.groq.temperature,
        max_tokens: config.groq.maxTokens,
      },
      {
        headers: {
          'Authorization': `Bearer ${config.groq.apiKey}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const answer = response.data.choices[0]?.message?.content || '';
    const tokenCount = response.data.usage?.total_tokens || 0;

    return { answer, tokenCount };
  } catch (error: any) {
    logger.error('Groq generation failed', { error: error.message });
    throw error;
  }
}


/**
 * Generate answer using RAG
 */
export async function generateAnswer(
  question: string,
  repositoryId: number,
  userId?: string
): Promise<RAGResponse> {
  const startTime = Date.now();
  
  try {
    // Step 1: Generate query embedding
    const queryEmbeddingResult = await generateEmbedding(question);
    const queryEmbedding = queryEmbeddingResult.embedding;
    
    // Step 2: Retrieve relevant documents
    const documents = await retrieveDocuments(queryEmbedding, repositoryId);
    
    if (documents.length === 0) {
      return {
        answer: "I couldn't find relevant information in the repository documentation to answer your question. Please try rephrasing or check if the information exists in the repository.",
        sources: [],
        modelVersion: 'v1',
        tokenCount: 0,
        latencyMs: Date.now() - startTime,
      };
    }
    
    // Step 3: Assemble context
    const context = assembleContext(documents);
    
    // Step 4: Get prompt variant
    const variant = await getPromptVariant(userId);
    
    // Step 5: Format prompt
    const repoResult = await query(
      'SELECT full_name FROM repositories WHERE id = $1',
      [repositoryId]
    );
    const repoName = repoResult.rows[0]?.full_name || 'this repository';
    
    const userPrompt = variant.promptTemplate
      .replace('{{repo_name}}', repoName)
      .replace('{{context}}', context)
      .replace('{{question}}', question);
    
    // Step 6: Generate answer using Groq
    const result = await generateAnswerGroq(variant.systemPrompt, userPrompt);
    const answer = result.answer;
    const tokenCount = result.tokenCount;
    const modelVersion = `groq-${config.groq.model}`;
    
    // Step 7: Format sources
    const sources = documents.map(doc => ({
      id: doc.id,
      sourceType: doc.sourceType,
      sourceId: doc.sourceId,
      sourceUrl: doc.sourceUrl,
      title: doc.metadata.title,
      similarity: doc.similarity,
    }));
    
    const latencyMs = Date.now() - startTime;
    
    logger.info('RAG query completed', {
      repositoryId,
      questionLength: question.length,
      documentsRetrieved: documents.length,
      tokenCount,
      latencyMs,
      modelVersion,
      provider: 'groq',
    });
    
    return {
      answer,
      sources,
      modelVersion,
      tokenCount,
      latencyMs,
    };
  } catch (error: any) {
    logger.error('RAG generation failed', { error: error.message, repositoryId });
    throw error;
  }
}

/**
 * Check for potential hallucination (heuristic)
 */
export function checkHallucination(
  answer: string,
  sources: RetrievedDocument[]
): boolean {
  if (sources.length === 0) return false;
  
  const sourceMentions = sources.some(source => {
    const sourceLabel = source.sourceType === 'issue' ? `#${source.sourceId}` : source.sourceId;
    return answer.toLowerCase().includes(sourceLabel.toLowerCase()) ||
           answer.toLowerCase().includes('source') ||
           answer.toLowerCase().includes('issue') ||
           answer.toLowerCase().includes('readme');
  });
  
  return !sourceMentions && sources.length > 0;
}
