import { Request, Response, NextFunction } from 'express';
import logger from '../utils/logger.js';

/**
 * Authentication middleware
 * 
 * Design decisions:
 * 1. GitHub OAuth integration:
 *   - Verify JWT tokens from GitHub OAuth flow
 *   - Extract user ID from token
 *   - Optional auth for public endpoints (query)
 *   - Required auth for admin endpoints (ingest, metrics)
 * 
 * 2. Token validation:
 *   - In production, use proper JWT verification library
 *   - For now, simplified token check
 *   - Extract user ID for tracking and rate limiting
 */

export interface AuthenticatedRequest extends Request {
  userId?: string;
  githubToken?: string;
}

/**
 * Optional authentication - adds user info if token present
 */
export function optionalAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    // In production, verify JWT token here
    // For now, extract user ID from token (simplified)
    try {
      // Decode JWT payload (simplified - use proper library in production)
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
      req.userId = payload.sub || payload.userId;
      req.githubToken = payload.githubToken; // If stored in token
    } catch (error) {
      // Invalid token, continue without auth
      logger.debug('Invalid token format', { error });
    }
  }
  
  next();
}

/**
 * Required authentication - returns 401 if no token
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  
  const token = authHeader.substring(7);
  
  try {
    // In production, use proper JWT verification
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    req.userId = payload.sub || payload.userId;
    req.githubToken = payload.githubToken;
    
    if (!req.userId) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    
    next();
  } catch (error) {
    logger.warn('Authentication failed', { error });
    return res.status(401).json({ error: 'Invalid token' });
  }
}

