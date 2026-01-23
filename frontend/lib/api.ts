import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3002';

const api = axios.create({
  baseURL: `${API_URL}/api`,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface QueryRequest {
  question: string;
  repositoryId: number;
}

export interface QueryResponse {
  answer: string;
  sources: Array<{
    id: number;
    sourceType: string;
    sourceId: string;
    sourceUrl: string;
    title?: string;
    similarity: number;
  }>;
  queryLogId: number;
  modelVersion: string;
  latencyMs: number;
  potentialHallucination: boolean;
}

export interface FeedbackRequest {
  queryLogId: number;
  feedbackType: 'positive' | 'negative' | 'correction';
  feedbackText?: string;
  correctedAnswer?: string;
}

export interface Repository {
  id: number;
  full_name: string;
  last_synced_at: string;
  document_count: number;
  total_queries: number;
  last_query_at: string;
}

export interface GitHubRepository {
  id: number;
  full_name: string;
  name: string;
  owner: string;
  description: string | null;
  private: boolean;
  html_url: string;
  stargazers_count: number;
  updated_at: string;
  language: string | null;
}

export interface GitHubAuthResponse {
  authUrl: string;
  state: string;
}

export interface GitHubCallbackResponse {
  success: boolean;
  token: string;
  user: {
    id: number;
    login: string;
    name: string;
    avatar_url: string;
  };
}

export interface IngestRequest {
  owner: string;
  name: string;
  incremental?: boolean;
}

export const queryAPI = {
  query: async (data: QueryRequest): Promise<QueryResponse> => {
    const response = await api.post<QueryResponse>('/query', data);
    return response.data;
  },
  
  submitFeedback: async (data: FeedbackRequest): Promise<{ success: boolean; feedbackId: number }> => {
    const response = await api.post('/feedback', data);
    return response.data;
  },
  
  getRepositories: async (): Promise<Repository[]> => {
    const response = await api.get('/metrics/repositories');
    return response.data;
  },
  
  getGitHubAuthUrl: async (redirectUri?: string): Promise<GitHubAuthResponse> => {
    const params = redirectUri ? { redirect_uri: redirectUri } : {};
    const response = await api.get('/github/auth/url', { params });
    return response.data;
  },
  
  githubCallback: async (code: string, state?: string): Promise<GitHubCallbackResponse> => {
    const response = await api.post('/github/auth/callback', { code, state });
    return response.data;
  },
  
  getGitHubRepositories: async (token: string, searchQuery?: string): Promise<{ repositories: GitHubRepository[]; total: number }> => {
    const response = await api.get('/github/repositories', {
      params: { q: searchQuery },
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    return response.data;
  },
  
  searchGitHubRepositories: async (query: string): Promise<{ repositories: GitHubRepository[]; total: number }> => {
    const response = await api.get('/github/repositories/search', {
      params: { q: query },
    });
    return response.data;
  },
  
  ingestRepository: async (data: IngestRequest, token?: string): Promise<{ success: boolean; repositoryId: number; documentsProcessed: number }> => {
    const headers: any = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    // Also include token in body as fallback
    const body = token ? { ...data, githubToken: token } : data;
    const response = await api.post('/ingest', body, { headers });
    return response.data;
  },
};

export default api;

