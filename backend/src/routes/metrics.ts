import express from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validation.js';
import { query } from '../db/client.js';
import logger from '../utils/logger.js';

const router = express.Router();

/**
 * GET /metrics
 * 
 * Get aggregated metrics
 * 
 * Design decisions:
 * - Admin-only endpoint
 * - Returns query volume, accuracy, costs
 * - Supports date range filtering
 * - Pre-aggregated in daily_metrics for performance
 */
router.get(
  '/',
  requireAuth,
  validateQuery(z.object({
    repositoryId: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  })),
  async (req, res) => {
    try {
      const repositoryId = req.query.repositoryId 
        ? parseInt(req.query.repositoryId as string, 10)
        : null;
      const startDate = req.query.startDate as string || 
        new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const endDate = req.query.endDate as string || 
        new Date().toISOString().split('T')[0];
      
      let metricsQuery = `
        SELECT 
          date,
          repository_id,
          SUM(total_queries) as total_queries,
          AVG(avg_latency_ms)::INTEGER as avg_latency_ms,
          SUM(total_cost_usd) as total_cost_usd,
          SUM(positive_feedback_count) as positive_feedback_count,
          SUM(negative_feedback_count) as negative_feedback_count
        FROM daily_metrics
        WHERE date >= $1 AND date <= $2
      `;
      
      const params: any[] = [startDate, endDate];
      
      if (repositoryId) {
        metricsQuery += ' AND repository_id = $3';
        params.push(repositoryId);
      }
      
      metricsQuery += ' GROUP BY date, repository_id ORDER BY date DESC';
      
      const metricsResult = await query(metricsQuery, params);
      
      // Get repository names
      const repoIds = [...new Set(metricsResult.rows.map((r: any) => r.repository_id))];
      const reposResult = await query(
        'SELECT id, full_name FROM repositories WHERE id = ANY($1)',
        [repoIds]
      );
      
      const repoMap = new Map(reposResult.rows.map((r: any) => [r.id, r.full_name]));
      
      // Calculate accuracy score
      const accuracyData = metricsResult.rows.map((row: any) => {
        const totalFeedback = (row.positive_feedback_count || 0) + (row.negative_feedback_count || 0);
        const accuracy = totalFeedback > 0
          ? (row.positive_feedback_count || 0) / totalFeedback
          : null;
        
        return {
          ...row,
          repositoryName: repoMap.get(row.repository_id),
          accuracyScore: accuracy,
        };
      });
      
      // Aggregate totals
      const totals = accuracyData.reduce((acc: any, row: any) => ({
        totalQueries: acc.totalQueries + (parseInt(row.total_queries) || 0),
        totalCost: acc.totalCost + parseFloat(row.total_cost_usd || 0),
        totalPositiveFeedback: acc.totalPositiveFeedback + (parseInt(row.positive_feedback_count) || 0),
        totalNegativeFeedback: acc.totalNegativeFeedback + (parseInt(row.negative_feedback_count) || 0),
      }), {
        totalQueries: 0,
        totalCost: 0,
        totalPositiveFeedback: 0,
        totalNegativeFeedback: 0,
      });
      
      const overallAccuracy = (totals.totalPositiveFeedback + totals.totalNegativeFeedback) > 0
        ? totals.totalPositiveFeedback / (totals.totalPositiveFeedback + totals.totalNegativeFeedback)
        : null;
      
      res.json({
        period: { startDate, endDate },
        dailyMetrics: accuracyData,
        totals: {
          ...totals,
          overallAccuracy,
          avgCostPerQuery: totals.totalQueries > 0 
            ? totals.totalCost / totals.totalQueries 
            : 0,
        },
      });
    } catch (error: any) {
      logger.error('Failed to get metrics', { error: error.message });
      res.status(500).json({ error: 'Failed to get metrics' });
    }
  }
);

/**
 * GET /metrics/repositories
 * 
 * Get list of repositories with summary metrics
 * Made public so frontend can load repositories without auth
 */
router.get(
  '/repositories',
  async (req, res) => {
    try {
      const result = await query(
        `SELECT 
          r.id,
          r.full_name,
          r.last_synced_at,
          COUNT(DISTINCT d.id) as document_count,
          COUNT(DISTINCT ql.id) as total_queries,
          MAX(ql.created_at) as last_query_at
         FROM repositories r
         LEFT JOIN documents d ON d.repository_id = r.id
         LEFT JOIN query_logs ql ON ql.repository_id = r.id
         GROUP BY r.id, r.full_name, r.last_synced_at
         ORDER BY r.created_at DESC`
      );
      
      res.json(result.rows);
    } catch (error: any) {
      logger.error('Failed to get repository metrics', { error: error.message });
      res.status(500).json({ error: 'Failed to get repository metrics' });
    }
  }
);

export default router;

