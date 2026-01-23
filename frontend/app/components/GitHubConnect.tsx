'use client';

import { useState, useEffect } from 'react';
import { Github, Search, Loader2, Plus, CheckCircle, AlertCircle } from 'lucide-react';
import { queryAPI, GitHubRepository } from '@/lib/api';

interface GitHubConnectProps {
  onRepositoryIngested: () => void;
}

export default function GitHubConnect({ onRepositoryIngested }: GitHubConnectProps) {
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [githubToken, setGithubToken] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [repositories, setRepositories] = useState<GitHubRepository[]>([]);
  const [loading, setLoading] = useState(false);
  const [ingesting, setIngesting] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    // Check if user has GitHub token stored
    const storedToken = localStorage.getItem('github_token');
    if (storedToken) {
      setGithubToken(storedToken);
      setIsConnected(true);
    }
  }, []);

  const handleConnectGitHub = async () => {
    setIsConnecting(true);
    setError(null);
    
    try {
      // Use current page as callback URL (must match GitHub OAuth app settings)
      // The callback URL should be: http://localhost:3004/ (root page)
      const callbackUrl = `${window.location.origin}${window.location.pathname}`;
      const { authUrl } = await queryAPI.getGitHubAuthUrl(callbackUrl);
      // Redirect to GitHub OAuth
      window.location.href = authUrl;
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to connect to GitHub');
      setIsConnecting(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    
    setLoading(true);
    setError(null);
    
    try {
      let result;
      if (githubToken) {
        result = await queryAPI.getGitHubRepositories(githubToken, searchQuery);
      } else {
        result = await queryAPI.searchGitHubRepositories(searchQuery);
      }
      setRepositories(result.repositories);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to search repositories');
    } finally {
      setLoading(false);
    }
  };

  const handleIngestRepository = async (repo: GitHubRepository) => {
    setIngesting(repo.id);
    setError(null);
    setSuccess(null);
    
    try {
      const [owner, name] = repo.full_name.split('/');
      // Always pass token - backend will use env var GITHUB_TOKEN as fallback
      // But if user has connected GitHub, use their token for better permissions
      const tokenToUse = githubToken || undefined;
      const result = await queryAPI.ingestRepository(
        { owner, name, incremental: true },
        tokenToUse
      );
      
      setSuccess(`Repository "${repo.full_name}" has been added! Processing ${result.documentsProcessed} documents...`);
      setTimeout(() => {
        onRepositoryIngested();
        setSuccess(null);
      }, 2000);
    } catch (err: any) {
      setError(err.response?.data?.error || `Failed to add repository: ${err.message}`);
    } finally {
      setIngesting(null);
    }
  };

  // Handle OAuth callback
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const error = urlParams.get('error');
    
    if (error) {
      setError(`GitHub authentication failed: ${error}`);
      // Clean URL
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }
    
    if (code) {
      setIsConnecting(true);
      queryAPI.githubCallback(code)
        .then((response) => {
          localStorage.setItem('github_token', response.token);
          localStorage.setItem('github_user', JSON.stringify(response.user));
          setGithubToken(response.token);
          setIsConnected(true);
          setIsConnecting(false);
          // Clean URL
          window.history.replaceState({}, document.title, window.location.pathname);
        })
        .catch((err) => {
          setError(err.response?.data?.error || 'Failed to complete GitHub authentication');
          setIsConnecting(false);
          // Clean URL
          window.history.replaceState({}, document.title, window.location.pathname);
        });
    }
  }, []);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">
          Connect GitHub Repository
        </h2>
        <p className="text-gray-600 dark:text-gray-300">
          Connect your GitHub account to search and add repositories for AI-powered support.
        </p>
      </div>

      {!isConnected && (
        <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Github className="w-6 h-6 text-gray-600 dark:text-gray-400" />
              <div>
                <h3 className="font-medium text-gray-900 dark:text-white">GitHub Account</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Connect to access your repositories
                </p>
              </div>
            </div>
            <button
              onClick={handleConnectGitHub}
              disabled={isConnecting}
              className="px-4 py-2 bg-gray-900 dark:bg-white text-white dark:text-gray-900 rounded-lg hover:bg-gray-800 dark:hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
            >
              {isConnecting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Connecting...
                </>
              ) : (
                <>
                  <Github className="w-4 h-4" />
                  Connect GitHub
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {isConnected && (
        <div className="border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 rounded-lg p-4">
          <div className="flex items-center gap-2 text-green-700 dark:text-green-300">
            <CheckCircle className="w-5 h-5" />
            <span className="font-medium">GitHub Connected</span>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label htmlFor="search" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Search Repositories
          </label>
          <div className="flex gap-2">
            <input
              id="search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="e.g., vercel/next.js or search by name"
              className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
            />
            <button
              onClick={handleSearch}
              disabled={loading || !searchQuery.trim()}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Search className="w-5 h-5" />
              )}
              Search
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-medium text-red-800 dark:text-red-200">Error</h3>
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          </div>
        )}

        {success && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4 flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-green-700 dark:text-green-300">{success}</p>
          </div>
        )}

        {repositories.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-medium text-gray-900 dark:text-white">
              Found {repositories.length} repositories
            </h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {repositories.map((repo) => (
                <div
                  key={repo.id}
                  className="flex items-center justify-between p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="font-medium text-gray-900 dark:text-white">
                        {repo.full_name}
                      </h4>
                      {repo.private && (
                        <span className="px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 rounded">
                          Private
                        </span>
                      )}
                    </div>
                    {repo.description && (
                      <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                        {repo.description}
                      </p>
                    )}
                    <div className="flex items-center gap-4 mt-2 text-xs text-gray-500 dark:text-gray-500">
                      {repo.language && <span>{repo.language}</span>}
                      <span>⭐ {repo.stargazers_count}</span>
                      <span>Updated {new Date(repo.updated_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleIngestRepository(repo)}
                    disabled={ingesting === repo.id}
                    className="ml-4 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
                  >
                    {ingesting === repo.id ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Adding...
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        Add
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

