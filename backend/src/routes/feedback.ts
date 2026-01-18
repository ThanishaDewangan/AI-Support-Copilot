import express from 'express';
import { z } from 'zod';
import { optionalAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { validateBody } from '../middleware/validation.js';
import { query } from '../db/client.js';
import logger from '../utils/logger.js';

const router = express.Router();

const feedbackSchema = z.object({
  queryLogId: z.number().int().positive(),
  feedbackType: z.enum(['positive', 'negative', 'correction']),
  feedbackText: z.string().optional(),
  correctedAnswer: z.string().optional(),
});

/**
 * POST /feedback
 * 
 * Submit feedback on a query response
 * 
 * Design decisions:
 * - Optional auth (allows anonymous feedback)
 * - Tracks feedback for learning and A/B testing
 * - Corrections can be used to improve prompts
 * - Used to calculate accuracy metrics
 */
router.post(
  '/',
  optionalAuth,
  validateBody(feedbackSchema),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { queryLogId, feedbackType, feedbackText, correctedAnswer } = req.body;
      
      // Verify query log exists
      const logCheck = await query(
        'SELECT id, repository_id FROM query_logs WHERE id = $1',
        [queryLogId]
      );
      
      if (logCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Query log not found' });
      }
      
      // Insert feedback
      const result = await query(
        `INSERT INTO feedback 
         (query_log_id, user_id, feedback_type, feedback_text, corrected_answer)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [queryLogId, req.userId || null, feedbackType, feedbackText || null, correctedAnswer || null]
      );
      
      // Update daily metrics
      const today = new Date().toISOString().split('T')[0];
      const repositoryId = logCheck.rows[0].repository_id;
      
      if (feedbackType === 'positive') {
        await query(
          `INSERT INTO daily_metrics (date, repository_id, positive_feedback_count)
           VALUES ($1, $2, 1)
           ON CONFLICT (date, repository_id)
           DO UPDATE SET positive_feedback_count = daily_metrics.positive_feedback_count + 1`,
          [today, repositoryId]
        );
      } else if (feedbackType === 'negative') {
        await query(
          `INSERT INTO daily_metrics (date, repository_id, negative_feedback_count)
           VALUES ($1, $2, 1)
           ON CONFLICT (date, repository_id)
           DO UPDATE SET negative_feedback_count = daily_metrics.negative_feedback_count + 1`,
          [today, repositoryId]
        );
      }
      
      logger.info('Feedback submitted', {
        feedbackId: result.rows[0].id,
        queryLogId,
        feedbackType,
        userId: req.userId,
      });
      
      res.json({
        success: true,
        feedbackId: result.rows[0].id,
      });
    } catch (error: any) {
      logger.error('Feedback submission failed', { error: error.message });
      res.status(500).json({
        error: 'Feedback submission failed',
        message: error.message,
      });
    }
  }
);

/**
 * GET /feedback/:queryLogId
 * 
 * Get feedback for a specific query
 */
router.get(
  '/:queryLogId',
  optionalAuth,
  async (req, res) => {
    try {
      const queryLogId = parseInt(req.params.queryLogId, 10);
      
      const result = await query(
        'SELECT * FROM feedback WHERE query_log_id = $1 ORDER BY created_at DESC',
        [queryLogId]
      );
      
      res.json(result.rows);
    } catch (error: any) {
      logger.error('Failed to get feedback', { error: error.message });
      res.status(500).json({ error: 'Failed to get feedback' });
    }
  }
);

export default router;

