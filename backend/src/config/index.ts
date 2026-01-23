import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3002', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  
  database: {
    url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/ai_copilot',
  },
  
  // AI Provider Configuration
  // Using Groq (LLM) + Hugging Face (Embeddings) - Both FREE!
  groq: {
    apiKey: process.env.GROQ_API_KEY || '',
    model: process.env.GROQ_MODEL || 'llama-3.1-70b-versatile',
    baseURL: 'https://api.groq.com/openai/v1',
    maxTokens: 2000,
    temperature: 0.1,
  },
  
  huggingface: {
    apiKey: process.env.HUGGINGFACE_API_KEY || '',
    embeddingModel: process.env.HUGGINGFACE_EMBEDDING_MODEL || 'sentence-transformers/all-MiniLM-L6-v2',
    embeddingDimensions: 384, // all-MiniLM-L6-v2 dimensions
    embeddingAPI: `https://api-inference.huggingface.co/models/${process.env.HUGGINGFACE_EMBEDDING_MODEL || 'sentence-transformers/all-MiniLM-L6-v2'}`,
  },
  
  github: {
    clientId: process.env.GITHUB_CLIENT_ID || '',
    clientSecret: process.env.GITHUB_CLIENT_SECRET || '',
    callbackUrl: process.env.GITHUB_CALLBACK_URL || 'http://localhost:3004',
  },
  
  jwt: {
    secret: process.env.JWT_SECRET || 'change-me-in-production',
    expiresIn: '7d',
  },
  
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15 minutes
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
  },
  
  rag: {
    topK: parseInt(process.env.RAG_TOP_K || '5', 10), // Retrieve top 5 chunks
    similarityThreshold: parseFloat(process.env.RAG_SIMILARITY_THRESHOLD || '0.0'),
    maxContextLength: 4000, // Max characters for context window
  },
  
  chunking: {
    chunkSize: parseInt(process.env.CHUNK_SIZE || '1000', 10), // Characters per chunk
    chunkOverlap: parseInt(process.env.CHUNK_OVERLAP || '200', 10), // Overlap between chunks
  },
  
  features: {
    enableABTesting: process.env.ENABLE_AB_TESTING === 'true',
    enableMetrics: process.env.ENABLE_METRICS !== 'false',
  },
};

// Validate required config
if (!config.groq.apiKey) {
  console.warn('WARNING: GROQ_API_KEY not set. Get free API key at https://console.groq.com/');
}
if (!config.huggingface.apiKey) {
  console.warn('WARNING: HUGGINGFACE_API_KEY not set. Get free API key at https://huggingface.co/settings/tokens');
}

if (!config.github.clientId || !config.github.clientSecret) {
  console.warn('WARNING: GitHub OAuth credentials not set. Auth features will not work.');
}

