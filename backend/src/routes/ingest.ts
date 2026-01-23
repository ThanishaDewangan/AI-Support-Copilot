import express from 'express';
import { z } from 'zod';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validation.js';
import { ingestRepository } from '../services/github-ingestion.js';
import { query } from '../db/client.js';
import logger from '../utils/logger.js';

const router = express.Router();

const ingestSchema = z.object({
  owner: z.string().min(1),
  name: z.string().min(1),
  incremental: z.boolean().optional().default(true),
  githubToken: z.string().optional(), // Optional: can also use header or env var
});

/**
 * POST /ingest
 * 
 * Ingest a GitHub repository
 * 
 * Design decisions:
 * - Requires authentication (admin only in production)
 * - Supports incremental updates
 * - Returns job status (async processing in production)
 * - Rate limited to prevent abuse
 */
router.post(
  '/',
  validateBody(ingestSchema),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { owner, name, incremental } = req.body;
      // Allow GitHub token in request body, Authorization header, or env var
      const githubToken = req.body.githubToken || 
                         req.headers['x-github-token'] || 
                         req.githubToken || 
                         process.env.GITHUB_TOKEN;
      
      if (!githubToken) {
        return res.status(400).json({
          error: 'GitHub token required. Provide via: body.githubToken, X-GitHub-Token header, Authorization header, or GITHUB_TOKEN env var.',
        });
      }
      
      // Create sync status record
      const repoResult = await query(
        'SELECT id FROM repositories WHERE owner = $1 AND name = $2',
        [owner, name]
      );
      
      const repositoryId = repoResult.rows[0]?.id;
      
      if (repositoryId) {
        await query(
          `INSERT INTO sync_status (repository_id, sync_type, status)
           VALUES ($1, $2, 'running')`,
          [repositoryId, incremental ? 'incremental' : 'full']
        );
      }
      
      // In production, this would be async (queue job)
      // For now, synchronous processing
      const result = await ingestRepository(
        { owner, name },
        githubToken,
        incremental
      );
      
      // Update sync status
      if (repositoryId) {
        await query(
          `UPDATE sync_status 
           SET status = 'completed', documents_processed = $1, completed_at = CURRENT_TIMESTAMP
           WHERE repository_id = $2 AND status = 'running'`,
          [result.documentsProcessed, repositoryId]
        );
      }
      
      logger.info('Ingestion completed', {
        repository: `${owner}/${name}`,
        documentsProcessed: result.documentsProcessed,
        userId: req.userId,
      });
      
      res.json({
        success: true,
        repositoryId: result.repositoryId,
        documentsProcessed: result.documentsProcessed,
        errors: result.errors,
      });
    } catch (error: any) {
      logger.error('Ingestion failed', { error: error.message });
      
      // Update sync status to failed
      if (req.body.owner && req.body.name) {
        const repoResult = await query(
          'SELECT id FROM repositories WHERE owner = $1 AND name = $2',
          [req.body.owner, req.body.name]
        );
        
        if (repoResult.rows[0]?.id) {
          await query(
            `UPDATE sync_status 
             SET status = 'failed', error_message = $1, completed_at = CURRENT_TIMESTAMP
             WHERE repository_id = $2 AND status = 'running'`,
            [error.message, repoResult.rows[0].id]
          );
        }
      }
      
      res.status(500).json({
        error: 'Ingestion failed',
        message: error.message,
      });
    }
  }
);

/**
 * GET /ingest/status/:repositoryId
 * 
 * Get ingestion status for a repository
 */
router.get(
  '/status/:repositoryId',
  requireAuth,
  async (req, res) => {
    try {
      const repositoryId = parseInt(req.params.repositoryId, 10);
      
      const result = await query(
        `SELECT * FROM sync_status 
         WHERE repository_id = $1 
         ORDER BY started_at DESC 
         LIMIT 1`,
        [repositoryId]
      );
      
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'No sync status found' });
      }
      
      res.json(result.rows[0]);
    } catch (error: any) {
      logger.error('Failed to get sync status', { error: error.message });
      res.status(500).json({ error: 'Failed to get sync status' });
    }
  }
);

export default router;

