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
};

export default api;

