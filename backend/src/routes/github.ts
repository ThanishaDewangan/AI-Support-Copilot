import express from 'express';
import { z } from 'zod';
import { Octokit } from '@octokit/rest';
import { config } from '../config/index.js';
import { validateQuery, validateBody } from '../middleware/validation.js';
import { optionalAuth, AuthenticatedRequest } from '../middleware/auth.js';
import { query } from '../db/client.js';
import logger from '../utils/logger.js';
import axios from 'axios';

const router = express.Router();

/**
 * GET /github/auth/url
 * 
 * Get GitHub OAuth authorization URL
 */
router.get('/auth/url', (req, res) => {
  // Get callback URL from query param or config (frontend can specify its own callback)
  const redirectUri = (req.query.redirect_uri as string) || config.github.callbackUrl;
  const clientId = config.github.clientId;
  
  if (!clientId) {
    return res.status(400).json({
      error: 'GitHub OAuth not configured. Please set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.',
    });
  }
  
  const state = Math.random().toString(36).substring(7);
  const authUrl = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=repo read:org&state=${state}`;
  
  res.json({ authUrl, state });
});

/**
 * POST /github/auth/callback
 * 
 * Handle GitHub OAuth callback and exchange code for token
 */
router.post(
  '/auth/callback',
  validateBody(z.object({
    code: z.string(),
    state: z.string().optional(),
  })),
  async (req, res) => {
    try {
      const { code } = req.body;
      
      if (!config.github.clientId || !config.github.clientSecret) {
        return res.status(400).json({
          error: 'GitHub OAuth not configured',
        });
      }
      
      // Exchange code for access token
      const tokenResponse = await axios.post(
        'https://github.com/login/oauth/access_token',
        {
          client_id: config.github.clientId,
          client_secret: config.github.clientSecret,
          code,
        },
        {
          headers: {
            Accept: 'application/json',
          },
        }
      );
      
      if (tokenResponse.data.error) {
        logger.error('GitHub OAuth token exchange failed', {
          error: tokenResponse.data.error,
          error_description: tokenResponse.data.error_description,
          error_uri: tokenResponse.data.error_uri,
        });
        return res.status(400).json({
          error: tokenResponse.data.error_description || tokenResponse.data.error || 'Failed to get access token',
          details: tokenResponse.data.error_uri ? `See: ${tokenResponse.data.error_uri}` : undefined,
        });
      }
      
      const accessToken = tokenResponse.data.access_token;
      
      // Get user info from GitHub
      const userResponse = await axios.get('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      
      const githubUser = userResponse.data;
      
      // In production, store user and token in database
      // For now, return token (should be JWT in production)
      res.json({
        success: true,
        token: accessToken, // In production, create JWT token
        user: {
          id: githubUser.id,
          login: githubUser.login,
          name: githubUser.name,
          avatar_url: githubUser.avatar_url,
        },
      });
    } catch (error: any) {
      logger.error('GitHub OAuth callback failed', { error: error.message });
      res.status(500).json({
        error: 'Failed to complete GitHub authentication',
        message: error.message,
      });
    }
  }
);

/**
 * GET /github/repositories
 * 
 * Get user's GitHub repositories (requires authentication)
 */
router.get(
  '/repositories',
  optionalAuth,
  validateQuery(z.object({
    q: z.string().optional(),
    per_page: z.string().optional(),
    page: z.string().optional(),
  })),
  async (req: AuthenticatedRequest, res) => {
    try {
      const githubToken = req.githubToken || req.headers.authorization?.replace('Bearer ', '');
      
      if (!githubToken) {
        return res.status(401).json({
          error: 'GitHub token required. Please connect your GitHub account first.',
        });
      }
      
      const octokit = new Octokit({ auth: githubToken });
      const searchQuery = req.query.q as string || '';
      const perPage = parseInt(req.query.per_page as string || '30', 10);
      const page = parseInt(req.query.page as string || '1', 10);
      
      let repos;
      
      if (searchQuery) {
        // Search repositories
        const response = await octokit.rest.search.repos({
          q: `${searchQuery} in:name`,
          per_page: perPage,
          page,
        });
        repos = response.data.items;
      } else {
        // Get user's repositories
        const response = await octokit.rest.repos.listForAuthenticatedUser({
          per_page: perPage,
          page,
          sort: 'updated',
        });
        repos = response.data;
      }
      
      // Format repositories
      const formattedRepos = repos.map((repo: any) => ({
        id: repo.id,
        full_name: repo.full_name,
        name: repo.name,
        owner: repo.owner.login,
        description: repo.description,
        private: repo.private,
        html_url: repo.html_url,
        stargazers_count: repo.stargazers_count,
        updated_at: repo.updated_at,
        language: repo.language,
      }));
      
      res.json({
        repositories: formattedRepos,
        total: repos.length,
      });
    } catch (error: any) {
      logger.error('Failed to fetch GitHub repositories', { error: error.message });
      
      if (error.status === 401) {
        return res.status(401).json({
          error: 'Invalid or expired GitHub token. Please reconnect your account.',
        });
      }
      
      res.status(500).json({
        error: 'Failed to fetch repositories',
        message: error.message,
      });
    }
  }
);

/**
 * GET /github/repositories/search
 * 
 * Search public GitHub repositories (no auth required for public repos)
 */
router.get(
  '/repositories/search',
  validateQuery(z.object({
    q: z.string().min(1),
    per_page: z.string().optional(),
    page: z.string().optional(),
  })),
  async (req, res) => {
    try {
      // Use unauthenticated client for public repos
      const octokit = new Octokit();
      const searchQuery = req.query.q as string;
      const perPage = parseInt(req.query.per_page as string || '30', 10);
      const page = parseInt(req.query.page as string || '1', 10);
      
      const response = await octokit.rest.search.repos({
        q: searchQuery,
        per_page: perPage,
        page,
      });
      
      const formattedRepos = response.data.items.map((repo: any) => ({
        id: repo.id,
        full_name: repo.full_name,
        name: repo.name,
        owner: repo.owner.login,
        description: repo.description,
        private: repo.private,
        html_url: repo.html_url,
        stargazers_count: repo.stargazers_count,
        updated_at: repo.updated_at,
        language: repo.language,
      }));
      
      res.json({
        repositories: formattedRepos,
        total: response.data.total_count,
      });
    } catch (error: any) {
      logger.error('Failed to search GitHub repositories', { error: error.message });
      res.status(500).json({
        error: 'Failed to search repositories',
        message: error.message,
      });
    }
  }
);

export default router;

