-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Repositories table
CREATE TABLE IF NOT EXISTS repositories (
    id SERIAL PRIMARY KEY,
    owner VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    full_name VARCHAR(511) NOT NULL UNIQUE,
    default_branch VARCHAR(255) DEFAULT 'main',
    last_synced_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Documents table (chunks from README, docs, issues, discussions)
CREATE TABLE IF NOT EXISTS documents (
    id SERIAL PRIMARY KEY,
    repository_id INTEGER REFERENCES repositories(id) ON DELETE CASCADE,
    source_type VARCHAR(50) NOT NULL, -- 'readme', 'docs', 'issue', 'discussion'
    source_id VARCHAR(255), -- GitHub issue/discussion number or file path
    source_url TEXT,
    content TEXT NOT NULL,
    chunk_index INTEGER DEFAULT 0, -- For multi-chunk documents
    metadata JSONB DEFAULT '{}', -- Store title, labels, author, etc.
    embedding vector(384), -- Hugging Face all-MiniLM-L6-v2 (384 dims) - FREE tier default
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for vector similarity search
CREATE INDEX IF NOT EXISTS documents_embedding_idx ON documents 
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Indexes for filtering
CREATE INDEX IF NOT EXISTS documents_repository_idx ON documents(repository_id);
CREATE INDEX IF NOT EXISTS documents_source_type_idx ON documents(source_type);
CREATE INDEX IF NOT EXISTS documents_source_id_idx ON documents(source_id);

-- Query logs for analytics
CREATE TABLE IF NOT EXISTS query_logs (
    id SERIAL PRIMARY KEY,
    repository_id INTEGER REFERENCES repositories(id) ON DELETE SET NULL,
    user_id VARCHAR(255), -- GitHub user ID
    query_text TEXT NOT NULL,
    query_embedding vector(384) NULL, -- Adjust based on embedding provider
    response_text TEXT,
    sources_used INTEGER[], -- Array of document IDs
    model_version VARCHAR(50) DEFAULT 'v1',
    latency_ms INTEGER,
    token_count INTEGER,
    cost_usd DECIMAL(10, 6),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Feedback table
CREATE TABLE IF NOT EXISTS feedback (
    id SERIAL PRIMARY KEY,
    query_log_id INTEGER REFERENCES query_logs(id) ON DELETE CASCADE,
    user_id VARCHAR(255),
    feedback_type VARCHAR(20) NOT NULL, -- 'positive', 'negative', 'correction'
    feedback_text TEXT,
    corrected_answer TEXT, -- For corrections
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- A/B test variants
CREATE TABLE IF NOT EXISTS ab_test_variants (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    prompt_template TEXT NOT NULL,
    system_prompt TEXT NOT NULL,
    is_active BOOLEAN DEFAULT true,
    traffic_percentage INTEGER DEFAULT 50, -- 0-100
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default prompt variants
INSERT INTO ab_test_variants (name, prompt_template, system_prompt, traffic_percentage) VALUES
('v1', 
 'You are a helpful AI assistant answering questions about {{repo_name}}. Use the following context to provide accurate, concise answers. If the context doesn''t contain enough information, say so.\n\nContext:\n{{context}}\n\nQuestion: {{question}}\n\nAnswer:',
 'You are an AI support copilot for developer communities. Your role is to answer technical questions accurately using project documentation, GitHub issues, and discussions. Always cite your sources and admit when you don''t know something.',
 50),
('v2',
 'You are a technical support assistant for {{repo_name}}. Answer the user''s question using ONLY the provided context. Be precise and cite specific sources.\n\nContext:\n{{context}}\n\nQuestion: {{question}}\n\nProvide a clear, actionable answer:',
 'You are an AI support copilot specializing in technical documentation. Prioritize accuracy over completeness. When citing sources, use the format [Source: filename/issue#]. If information is missing, explicitly state what is not available.',
 50)
ON CONFLICT (name) DO NOTHING;

-- Metrics aggregation table (for faster dashboard queries)
CREATE TABLE IF NOT EXISTS daily_metrics (
    id SERIAL PRIMARY KEY,
    date DATE NOT NULL UNIQUE,
    repository_id INTEGER REFERENCES repositories(id) ON DELETE SET NULL,
    total_queries INTEGER DEFAULT 0,
    avg_latency_ms INTEGER,
    total_cost_usd DECIMAL(10, 6) DEFAULT 0,
    positive_feedback_count INTEGER DEFAULT 0,
    negative_feedback_count INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Sync status tracking
CREATE TABLE IF NOT EXISTS sync_status (
    id SERIAL PRIMARY KEY,
    repository_id INTEGER REFERENCES repositories(id) ON DELETE CASCADE,
    sync_type VARCHAR(50) NOT NULL, -- 'full', 'incremental'
    status VARCHAR(20) NOT NULL, -- 'pending', 'running', 'completed', 'failed'
    documents_processed INTEGER DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP
);

-- Update timestamp trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_repositories_updated_at BEFORE UPDATE ON repositories
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_documents_updated_at BEFORE UPDATE ON documents
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_daily_metrics_updated_at BEFORE UPDATE ON daily_metrics
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

