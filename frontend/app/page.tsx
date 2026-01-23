'use client';

import { useState, useEffect } from 'react';
import { Search, Loader2, ThumbsUp, ThumbsDown, ExternalLink, AlertCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { queryAPI, QueryResponse, Repository } from '@/lib/api';
import GitHubConnect from './components/GitHubConnect';

export default function Home() {
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<number | null>(null);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGitHubConnect, setShowGitHubConnect] = useState(false);

  useEffect(() => {
    loadRepositories();
  }, []);

  const loadRepositories = async () => {
    try {
      const repos = await queryAPI.getRepositories();
      setRepositories(repos);
      if (repos.length > 0 && !selectedRepo) {
        setSelectedRepo(repos[0].id);
      }
      // Show GitHub connect if no repositories
      if (repos.length === 0) {
        setShowGitHubConnect(true);
      }
    } catch (err) {
      console.error('Failed to load repositories', err);
      // Show GitHub connect on error too
      setShowGitHubConnect(true);
    }
  };

  const handleRepositoryIngested = () => {
    loadRepositories();
    setShowGitHubConnect(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !question.trim()) return;

    setLoading(true);
    setError(null);
    setResponse(null);
    setFeedbackSubmitted(false);

    try {
      const result = await queryAPI.query({
        question: question.trim(),
        repositoryId: selectedRepo,
      });
      setResponse(result);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to get answer. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleFeedback = async (type: 'positive' | 'negative') => {
    if (!response?.queryLogId) return;

    try {
      await queryAPI.submitFeedback({
        queryLogId: response.queryLogId,
        feedbackType: type,
      });
      setFeedbackSubmitted(true);
    } catch (err) {
      console.error('Failed to submit feedback', err);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <header className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-2">
            AI Support Copilot
          </h1>
          <p className="text-gray-600 dark:text-gray-300">
            Ask questions about your repository documentation, issues, and discussions
          </p>
        </header>

        {showGitHubConnect && (
          <div className="mb-6">
            <GitHubConnect onRepositoryIngested={handleRepositoryIngested} />
          </div>
        )}

        {repositories.length > 0 && (
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                Ask a Question
              </h2>
              <button
                onClick={() => setShowGitHubConnect(true)}
                className="text-sm text-primary-600 dark:text-primary-400 hover:text-primary-700 dark:hover:text-primary-300"
              >
                + Add Repository
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="repository" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Repository
                </label>
                <select
                  id="repository"
                  value={selectedRepo || ''}
                  onChange={(e) => setSelectedRepo(parseInt(e.target.value))}
                  className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  disabled={loading}
                >
                  {repositories.map((repo) => (
                    <option key={repo.id} value={repo.id}>
                      {repo.full_name}
                    </option>
                  ))}
                </select>
              </div>

            <div>
              <label htmlFor="question" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Your Question
              </label>
              <div className="relative">
                <textarea
                  id="question"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g., How do I install this project? What are the main features?"
                  rows={4}
                  className="w-full px-4 py-3 pr-12 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-400"
                  disabled={loading}
                />
                <button
                  type="submit"
                  disabled={loading || !selectedRepo || !question.trim()}
                  className="absolute right-2 bottom-2 p-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Search className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
        )}

        {!showGitHubConnect && repositories.length === 0 && (
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 mb-6">
            <div className="text-center py-8">
              <p className="text-gray-600 dark:text-gray-400 mb-4">
                No repositories available. Connect GitHub to get started.
              </p>
              <button
                onClick={() => setShowGitHubConnect(true)}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
              >
                Connect GitHub
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-6 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-medium text-red-800 dark:text-red-200">Error</h3>
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          </div>
        )}

        {response && (
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 space-y-6">
            <div>
              <div className="flex items-start justify-between mb-4">
                <h2 className="text-2xl font-semibold text-gray-900 dark:text-white">Answer</h2>
                {response.potentialHallucination && (
                  <span className="px-3 py-1 bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-200 text-xs font-medium rounded-full">
                    Low confidence
                  </span>
                )}
              </div>
              <div className="prose dark:prose-invert max-w-none">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {response.answer}
                </ReactMarkdown>
              </div>
            </div>

            {response.sources.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
                  Sources
                </h3>
                <div className="space-y-2">
                  {response.sources.map((source) => (
                    <a
                      key={source.id}
                      href={source.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 p-3 bg-gray-50 dark:bg-gray-700 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors group"
                    >
                      <ExternalLink className="w-4 h-4 text-gray-400 group-hover:text-primary-600" />
                      <div className="flex-1">
                        <div className="font-medium text-gray-900 dark:text-white">
                          {source.sourceType === 'readme' 
                            ? 'README.md'
                            : source.sourceType === 'issue'
                            ? `Issue #${source.sourceId}`
                            : source.sourceId}
                        </div>
                        {source.title && (
                          <div className="text-sm text-gray-600 dark:text-gray-400">{source.title}</div>
                        )}
                        <div className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                          Similarity: {(source.similarity * 100).toFixed(1)}%
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-4 pt-4 border-t border-gray-200 dark:border-gray-700">
              <span className="text-sm text-gray-600 dark:text-gray-400">
                Was this helpful?
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => handleFeedback('positive')}
                  disabled={feedbackSubmitted}
                  className="flex items-center gap-2 px-4 py-2 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 rounded-lg hover:bg-green-100 dark:hover:bg-green-900/30 disabled:opacity-50 transition-colors"
                >
                  <ThumbsUp className="w-4 h-4" />
                  Yes
                </button>
                <button
                  onClick={() => handleFeedback('negative')}
                  disabled={feedbackSubmitted}
                  className="flex items-center gap-2 px-4 py-2 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/30 disabled:opacity-50 transition-colors"
                >
                  <ThumbsDown className="w-4 h-4" />
                  No
                </button>
              </div>
              {feedbackSubmitted && (
                <span className="text-sm text-green-600 dark:text-green-400">Thank you!</span>
              )}
            </div>

            <div className="text-xs text-gray-500 dark:text-gray-400 pt-2 border-t border-gray-200 dark:border-gray-700">
              Response time: {response.latencyMs}ms • Model: {response.modelVersion}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

