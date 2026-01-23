# AI Support Copilot

A production-grade AI support copilot for developer communities that answers technical questions using project-specific context from GitHub repositories, issues, and documentation.

## 🎯 Overview

This system reduces maintainer response load by automatically answering repeated technical questions using Retrieval-Augmented Generation (RAG). It ingests repository documentation, GitHub issues, and discussions, then provides accurate, source-attributed answers to user queries.

## 🏗️ Architecture

```
┌─────────────────┐
│   Next.js UI    │  Frontend: Question interface, citations, feedback
└────────┬────────┘
         │ HTTP/REST
┌────────▼─────────────────────────────────────────┐
│         Express.js API Server                    │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐       │
│  │  /query  │  │ /ingest  │  │/feedback │       │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘       │
└───────┼─────────────┼─────────────┼──────────────┘
        │             │             │
┌───────▼─────────────▼─────────────▼──────────────┐
│              RAG Service                          │
│  ┌──────────────┐      ┌──────────────────┐     │
│  │  Embeddings  │      │  Vector Search   │     │
│  │ (HuggingFace)│◄─────│   (pgvector)     │     │
│  └──────┬───────┘      └──────────────────┘     │
│         │                                         │
│  ┌──────▼──────────────────────────────────┐     │
│  │   LLM Generation (Groq)              │     │
│  └──────────────────────────────────────────┘     │
└───────────────────────────────────────────────────┘
        │                    │
┌───────▼────────┐  ┌────────▼──────────┐
│  PostgreSQL    │  │   GitHub API      │
│  + pgvector    │  │   (Ingestion)     │
└────────────────┘  └───────────────────┘
```

### Key Components

1. **Data Ingestion Pipeline**
   - Fetches README, docs, issues, and discussions from GitHub
   - Chunks text intelligently (preserves code blocks)
   - Generates embeddings using Hugging Face (free)
   - Stores in PostgreSQL with pgvector

2. **RAG System**
   - Converts queries to embeddings
   - Retrieves top-K similar chunks using cosine similarity
   - Assembles context with source attribution
   - Generates answers using Groq (free) or GPT-4 Turbo

3. **Feedback Loop**
   - Collects explicit feedback (👍/👎)
   - Tracks implicit signals (re-asks, abandonment)
   - Enables A/B testing of prompt variants
   - Calculates accuracy metrics

4. **Observability**
   - Query logging with latency and cost tracking
   - Daily metrics aggregation
   - Hallucination detection (heuristic)
   - Admin dashboard for analytics

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- PostgreSQL 15+ with pgvector extension
- Docker and Docker Compose (optional)
- **FREE API keys** (no credit card needed!):
- Groq API key (for LLM): https://console.groq.com/
- Hugging Face token (for embeddings): https://huggingface.co/settings/tokens
- GitHub Personal Access Token (for ingesting repos) OR GitHub OAuth credentials (for user auth)

### Local Development

1. **Clone and install dependencies:**

```bash
git clone <repo-url>
cd ai-support-copilot
npm install
cd backend && npm install
cd ../frontend && npm install
```

2. **Set up environment variables:**

```bash
# Run setup script (creates .env files automatically)
npm run setup

# Or manually copy and edit
cp backend/.env.example backend/.env

# Edit backend/.env and add your FREE API keys:
# - GROQ_API_KEY (get from https://console.groq.com/)
# - HUGGINGFACE_API_KEY (get from https://huggingface.co/settings/tokens)
```

3. **Start PostgreSQL with pgvector:**

```bash
docker-compose up -d postgres
```

4. **Run database migrations:**

**Option A: Using Docker (Recommended when using Docker PostgreSQL):**
```bash
# Run migrations directly in Docker container
Get-Content backend/src/db/init.sql | docker exec -i ai-copilot-db psql -U postgres -d ai_copilot
```

**Option B: Using Node.js migration script:**
```bash
cd backend
# Make sure DATABASE_URL in .env points to Docker: postgresql://postgres:postgres@localhost:5432/ai_copilot
npm run db:migrate
```

5. **Start backend:**

```bash
cd backend
npm run dev
```

6. **Start frontend:**

```bash
cd frontend
npm run dev
```

7. **Set up GitHub authentication (choose one):**

   **Option A: Personal Access Token (Simpler - Recommended for testing):**
   - Get token from: https://github.com/settings/tokens
   - Add to `backend/.env`: `GITHUB_TOKEN=your_token_here`
   - See [GITHUB_TOKEN_SETUP.md](./GITHUB_TOKEN_SETUP.md) for details

   **Option B: OAuth App (For production/user auth):**
   - Create OAuth app at: https://github.com/settings/developers
   - Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to `backend/.env`
   - See [GITHUB_SETUP.md](./GITHUB_SETUP.md) for details

8. **Ingest a repository:**

```bash
# Using Personal Access Token (simplest)
curl -X POST http://localhost:3002/api/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "owner": "vercel",
    "name": "next.js",
    "githubToken": "your_github_token_here"
  }'
```

8. **Query the system:**

Visit http://localhost:3000 and ask a question!

### Docker Deployment

```bash
# Build and start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop services
docker-compose down
```

## 📊 Database Schema

### Core Tables

- **repositories**: Track ingested repositories
- **documents**: Chunked content with embeddings (vector type)
- **query_logs**: All queries with metadata
- **feedback**: User feedback on answers
- **ab_test_variants**: Prompt variants for A/B testing
- **daily_metrics**: Pre-aggregated metrics for dashboards
- **sync_status**: Ingestion job tracking

See `backend/src/db/init.sql` for full schema.

## 🔧 Configuration

### Chunking Strategy

- **Chunk size**: 1000 characters
  - Balance between context preservation and retrieval precision
  - Smaller = better precision, larger = more context
  - ~200-250 tokens, fits embedding model context

- **Overlap**: 200 characters
  - Prevents information loss at boundaries
  - Ensures continuity for multi-part answers

- **Code block handling**: Preserved as single units
  - Code is self-contained, splitting breaks syntax
  - Markdown code fences detected and preserved

### RAG Parameters

- **Top-K retrieval**: 5 chunks (configurable)
- **Similarity threshold**: 0.7 (filters low-quality matches)
- **Max context length**: 4000 characters
- **Model**: GPT-4 Turbo (temperature: 0.1 for factual responses)

### Cost Optimization

**FREE Tier (Recommended):**
- **Embedding model**: Hugging Face (FREE - 1000 requests/month)
- **Generation model**: Groq (FREE - unlimited requests)
- **Total cost**: $0/month


## 📈 Metrics & Evaluation

### Tracked Metrics

- **Query volume**: Total queries per repository/day
- **Latency**: P50, P95, P99 response times
- **Cost**: Per query and aggregate costs
- **Accuracy**: Positive feedback / (positive + negative)
- **Retrieval precision**: Similarity scores of retrieved chunks

### Hallucination Detection

Heuristic check: If answer doesn't reference sources and context was provided, flag as potential hallucination.

### A/B Testing

- Compare prompt variants (v1 vs v2)
- Track accuracy, latency, and cost per variant
- Traffic split configurable per variant

## 🔒 Security & Ethics

### Implemented

- **Rate limiting**: 100 requests per 15 minutes per IP/user
- **Input validation**: Zod schemas for all endpoints
- **SQL injection prevention**: Parameterized queries
- **CORS**: Configured for frontend origin only
- **Helmet**: Security headers

### Prompt Injection Mitigation

- System prompts explicitly instruct to use only provided context
- User queries are embedded, not directly injected into prompts
- Source attribution helps users verify answers

### Data Access Controls

- Repository-level access control (planned)
- User authentication via GitHub OAuth
- Admin endpoints require authentication

### Abuse Prevention

- Rate limiting per IP and user
- Query length limits (1000 characters)
- Cost tracking to detect anomalies

## 🚦 Scalability Considerations

### Current Limits

- **Concurrent users**: ~100 (limited by DB connections)
- **Repositories**: Unlimited (per-tenant isolation)
- **Documents**: Millions (pgvector scales well)

### Scaling to 10× Usage

1. **Database**: Read replicas, connection pooling (PgBouncer)
2. **API**: Horizontal scaling with load balancer
3. **Embeddings**: Batch processing, caching, async jobs (Bull/BullMQ)
4. **Vector search**: Increase IVFFlat lists, consider HNSW index
5. **Caching**: Redis for frequent queries, CDN for static assets

### What Breaks First

- **Database connections**: Pool exhaustion
- **Groq rate limits**: Very generous free tier
- **Vector search latency**: Large document sets (>1M chunks)

### Tradeoffs Accepted

- Synchronous ingestion (vs async queue) for simplicity
- Single database instance (vs read replicas) for MVP
- No query result caching (vs Redis) for freshness

## 🧪 Testing

### Manual Testing

```bash
# Test ingestion
curl -X POST http://localhost:3001/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"owner": "owner", "name": "repo"}'

# Test query
curl -X POST http://localhost:3001/api/query \
  -H "Content-Type: application/json" \
  -d '{"question": "How do I install?", "repositoryId": 1}'

# Test feedback
curl -X POST http://localhost:3001/api/feedback \
  -H "Content-Type: application/json" \
  -d '{"queryLogId": 1, "feedbackType": "positive"}'
```

### Evaluation Scripts

See `backend/src/scripts/evaluate.ts` for sample evaluation runs.

## 📝 API Documentation

### POST /api/ingest

Ingest a GitHub repository.

**Request:**
```json
{
  "owner": "vercel",
  "name": "next.js",
  "incremental": true
}
```

**Response:**
```json
{
  "success": true,
  "repositoryId": 1,
  "documentsProcessed": 150,
  "errors": []
}
```

### POST /api/query

Query the RAG system.

**Request:**
```json
{
  "question": "How do I install this project?",
  "repositoryId": 1
}
```

**Response:**
```json
{
  "answer": "To install...",
  "sources": [
    {
      "id": 1,
      "sourceType": "readme",
      "sourceId": "README.md",
      "sourceUrl": "https://github.com/...",
      "similarity": 0.85
    }
  ],
  "queryLogId": 123,
  "modelVersion": "v1",
  "latencyMs": 1250,
  "potentialHallucination": false
}
```

### POST /api/feedback

Submit feedback on an answer.

**Request:**
```json
{
  "queryLogId": 123,
  "feedbackType": "positive",
  "feedbackText": "Very helpful!"
}
```

### GET /api/metrics

Get aggregated metrics (admin only).

**Query params:**
- `repositoryId` (optional)
- `startDate` (optional, default: 30 days ago)
- `endDate` (optional, default: today)

## 🎓 Interview Talking Points

### Why These Decisions?

1. **PostgreSQL + pgvector vs Pinecone**
   - Self-hosted, no vendor lock-in
   - Lower cost at scale
   - Better integration with existing data
   - Tradeoff: More operational overhead

2. **Chunk size: 1000 characters**
   - Empirical testing showed best precision/recall
   - Fits embedding model context window
   - Code blocks preserved as units

3. **Top-K = 5**
   - More chunks = better context but higher cost
   - 5 provides good coverage without token waste
   - Similarity threshold filters low-quality matches

4. **GPT-4 Turbo vs GPT-3.5**
   - Better reasoning for technical questions
   - More accurate source attribution
   - Worth the cost for production quality

5. **Incremental updates**
   - Saves API costs (only re-embed changed content)
   - Faster sync times
   - Tradeoff: More complex state management

6. **A/B testing framework**
   - Enables data-driven prompt improvement
   - Simple hash-based routing (upgradeable to proper framework)
   - Metrics tracked per variant

## 🔮 Future Improvements

### Short-term

- [ ] Async ingestion queue (Bull/BullMQ)
- [ ] Query result caching (Redis)
- [ ] GitHub Discussions support (GraphQL)
- [ ] Multi-repo queries
- [ ] Better hallucination detection (LLM-based)

### Medium-term

- [ ] Fine-tuned embedding model for code
- [ ] Semantic code search (beyond text)
- [ ] Discord integration
- [ ] Slack integration
- [ ] Webhook-based real-time updates

### Long-term

- [ ] Multi-modal support (images, diagrams)
- [ ] Fine-tuned LLM on project-specific data
- [ ] Active learning from corrections
- [ ] Multi-language support
- [ ] Self-improving prompts via reinforcement learning

## 📄 License

MIT License - see LICENSE file for details.

## 🤝 Contributing

Contributions welcome! Please read CONTRIBUTING.md first.

## 🙏 Acknowledgments

Built with:
- Next.js
- Express.js
- PostgreSQL + pgvector
- Groq API (FREE)
- Hugging Face API (FREE)
- TypeScript

---

**Built for FAANG/top startup interviews in 2026** 🚀

