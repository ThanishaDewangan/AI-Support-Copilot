#!/usr/bin/env node

/**
 * Setup script to create .env files from examples
 * Run with: node setup-env.js
 */

const fs = require('fs');
const path = require('path');

// Backend .env content
const backendEnv = `# Server Configuration
PORT=3001
NODE_ENV=development

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/ai_copilot
PGVECTOR_EXTENSION_PATH=/usr/share/postgresql/15/extension

# AI Provider (groq = FREE, openai = PAID)
AI_PROVIDER=groq

# Groq Configuration (FREE - Recommended)
# Get free API key at: https://console.groq.com/
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=llama-3.1-70b-versatile

# Hugging Face Configuration (FREE - for embeddings)
# Get free token at: https://huggingface.co/settings/tokens
HUGGINGFACE_API_KEY=your_huggingface_token_here
HUGGINGFACE_EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2

# OpenAI API (Optional - only if using OpenAI)
# TODO: Replace with your actual OpenAI API key from https://platform.openai.com/api-keys
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4-turbo-preview
EMBEDDING_MODEL=text-embedding-3-small

# GitHub OAuth (Optional - for authentication)
# TODO: Get these from https://github.com/settings/developers
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_CALLBACK_URL=http://localhost:3000/api/auth/callback

# JWT Secret (Change in production!)
# Generate a secure random string: openssl rand -base64 32
JWT_SECRET=dev-secret-change-in-production-use-openssl-rand-base64-32

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# Feature Flags
ENABLE_AB_TESTING=true
ENABLE_METRICS=true

# Database Connection Pool
DB_MAX_CONNECTIONS=20

# RAG Configuration
RAG_TOP_K=5
RAG_SIMILARITY_THRESHOLD=0.7

# Chunking Configuration
CHUNK_SIZE=1000
CHUNK_OVERLAP=200
`;

// Frontend .env.local content
const frontendEnv = `# API Configuration
NEXT_PUBLIC_API_URL=http://localhost:3001

# GitHub OAuth (Optional - for authentication)
# TODO: Get this from https://github.com/settings/developers
NEXT_PUBLIC_GITHUB_CLIENT_ID=
`;

// Create backend .env
const backendEnvPath = path.join(__dirname, 'backend', '.env');
if (!fs.existsSync(backendEnvPath)) {
  fs.writeFileSync(backendEnvPath, backendEnv);
  console.log('✅ Created backend/.env');
} else {
  console.log('⚠️  backend/.env already exists, skipping...');
}

// Create backend .env.example
const backendExamplePath = path.join(__dirname, 'backend', '.env.example');
if (!fs.existsSync(backendExamplePath)) {
  fs.writeFileSync(backendExamplePath, backendEnv);
  console.log('✅ Created backend/.env.example');
} else {
  console.log('⚠️  backend/.env.example already exists, skipping...');
}

// Create frontend .env.local
const frontendEnvPath = path.join(__dirname, 'frontend', '.env.local');
if (!fs.existsSync(frontendEnvPath)) {
  fs.writeFileSync(frontendEnvPath, frontendEnv);
  console.log('✅ Created frontend/.env.local');
} else {
  console.log('⚠️  frontend/.env.local already exists, skipping...');
}

// Create frontend .env.example
const frontendExamplePath = path.join(__dirname, 'frontend', '.env.example');
if (!fs.existsSync(frontendExamplePath)) {
  fs.writeFileSync(frontendExamplePath, frontendEnv);
  console.log('✅ Created frontend/.env.example');
} else {
  console.log('⚠️  frontend/.env.example already exists, skipping...');
}

console.log('\n📝 Next steps:');
console.log('1. Get FREE API keys (no credit card needed!):');
console.log('   - Groq: https://console.groq.com/ (for LLM)');
console.log('   - Hugging Face: https://huggingface.co/settings/tokens (for embeddings)');
console.log('2. Edit backend/.env and add your API keys');
console.log('3. (Optional) Add GitHub OAuth credentials for authentication');
console.log('4. Run: npm run dev');
console.log('\n✨ Environment setup complete!');
console.log('💡 Using FREE tier: Groq (LLM) + Hugging Face (Embeddings)');

