import express from 'express';
import { z } from 'zod';
import { optionalAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validation.js';
import { generateAnswer, checkHallucination } from '../services/rag.js';
import { query } from '../db/client.js';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';

const router = express.Router();

const querySchema = z.object({
  question: z.string().min(1).max(1000),
  repositoryId: z.number().int().positive(),
});

/**
 * POST /query
 * 
 * Query the RAG system
 * 
 * Design decisions:
 * - Public endpoint (optional auth for tracking)
 * - Rate limited per IP/user
 * - Logs all queries for analytics
 * - Returns sources for transparency
 * - Tracks costs and latency
 */
router.post(
  '/',
  optionalAuth,
  validateBody(querySchema),
  async (req: AuthenticatedRequest, res) => {
    const startTime = Date.now();
    
    try {
      const { question, repositoryId } = req.body;
      
      // Verify repository exists
      const repoCheck = await query(
        'SELECT id, full_name FROM repositories WHERE id = $1',
        [repositoryId]
      );
      
      if (repoCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Repository not found' });
      }
      
      // Generate answer
      const ragResponse = await generateAnswer(
        question,
        repositoryId,
        req.userId
      );
      
      // Check for hallucination (heuristic)
      const potentialHallucination = checkHallucination(
        ragResponse.answer,
        ragResponse.sources.map(s => ({
          id: s.id,
          content: '', // Not needed for check
          sourceType: s.sourceType,
          sourceId: s.sourceId,
          sourceUrl: s.sourceUrl,
          metadata: { title: s.title },
          similarity: s.similarity,
        }))
      );
      
      // Calculate cost (approximate)
      // GPT-4 Turbo: $0.01/1K input tokens, $0.03/1K output tokens
      // Embedding: $0.02/1M tokens
      const inputTokens = ragResponse.tokenCount * 0.7; // Rough estimate
      const outputTokens = ragResponse.tokenCount * 0.3;
      const costUsd = (inputTokens / 1000) * 0.01 + (outputTokens / 1000) * 0.03;
      
      // Log query
      const logResult = await query(
        `INSERT INTO query_logs 
         (repository_id, user_id, query_text, query_embedding, response_text, 
          sources_used, model_version, latency_ms, token_count, cost_usd)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          repositoryId,
          req.userId || null,
          question,
          JSON.stringify([]), // Query embedding (not stored for privacy)
          ragResponse.answer,
          ragResponse.sources.map(s => s.id),
          ragResponse.modelVersion,
          ragResponse.latencyMs,
          ragResponse.tokenCount,
          costUsd,
        ]
      );
      
      const queryLogId = logResult.rows[0]?.id;
      
      // Update daily metrics
      if (config.features.enableMetrics) {
        const today = new Date().toISOString().split('T')[0];
        await query(
          `INSERT INTO daily_metrics (date, repository_id, total_queries, avg_latency_ms, total_cost_usd)
           VALUES ($1, $2, 1, $3, $4)
           ON CONFLICT (date, repository_id) 
           DO UPDATE SET 
             total_queries = daily_metrics.total_queries + 1,
             avg_latency_ms = (daily_metrics.avg_latency_ms * daily_metrics.total_queries + $3) / (daily_metrics.total_queries + 1),
             total_cost_usd = daily_metrics.total_cost_usd + $4`,
          [today, repositoryId, ragResponse.latencyMs, costUsd]
        );
      }
      
      logger.info('Query processed', {
        queryLogId,
        repositoryId,
        questionLength: question.length,
        latencyMs: ragResponse.latencyMs,
        tokenCount: ragResponse.tokenCount,
        costUsd,
      });
      
      res.json({
        answer: ragResponse.answer,
        sources: ragResponse.sources,
        queryLogId,
        modelVersion: ragResponse.modelVersion,
        latencyMs: ragResponse.latencyMs,
        potentialHallucination,
      });
    } catch (error: any) {
      logger.error('Query failed', { error: error.message });
      res.status(500).json({
        error: 'Query failed',
        message: error.message,
      });
    }
  }
);

/**
 * GET /query/history
 * 
 * Get query history for a user (requires auth)
 */
router.get(
  '/history',
  optionalAuth,
  validateQuery(z.object({
    repositoryId: z.string().optional(),
    limit: z.string().optional(),
  })),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.userId) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      
      const limit = parseInt(req.query.limit as string || '50', 10);
      const repositoryId = req.query.repositoryId 
        ? parseInt(req.query.repositoryId as string, 10)
        : null;
      
      let queryText = `
        SELECT id, repository_id, query_text, response_text, created_at, latency_ms, token_count
        FROM query_logs
        WHERE user_id = $1
      `;
      const params: any[] = [req.userId];
      
      if (repositoryId) {
        queryText += ' AND repository_id = $2';
        params.push(repositoryId);
      }
      
      queryText += ' ORDER BY created_at DESC LIMIT $' + (params.length + 1);
      params.push(limit);
      
      const result = await query(queryText, params);
      
      res.json(result.rows);
    } catch (error: any) {
      logger.error('Failed to get query history', { error: error.message });
      res.status(500).json({ error: 'Failed to get query history' });
    }
  }
);

export default router;

