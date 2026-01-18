import axios from 'axios';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * Embedding service using Hugging Face (FREE)
 * 
 * Provider: Hugging Face
 * - Model: sentence-transformers/all-MiniLM-L6-v2
 * - 384 dimensions, good quality
 * - Free tier: 1000 requests/month
 */

interface EmbeddingResult {
  embedding: number[];
  tokenCount: number;
}

/**
 * Generate embedding using Hugging Face (FREE)
 */
async function generateEmbeddingHuggingFace(text: string): Promise<EmbeddingResult> {
  try {
    const response = await axios.post(
      config.huggingface.embeddingAPI,
      {
        inputs: text,
        model: config.huggingface.embeddingModel,
      },
      {
        headers: {
          'Authorization': `Bearer ${config.huggingface.apiKey}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const embedding = Array.isArray(response.data) && Array.isArray(response.data[0])
      ? response.data[0]
      : response.data;

    if (!Array.isArray(embedding)) {
      throw new Error('Invalid embedding response format');
    }

    logger.debug('Generated embedding (Hugging Face)', {
      textLength: text.length,
      embeddingLength: embedding.length,
      model: config.huggingface.embeddingModel,
    });

    return {
      embedding,
      tokenCount: Math.ceil(text.length / 4), // Rough estimate
    };
  } catch (error: any) {
    logger.error('Hugging Face embedding failed', { error: error.message });
    throw error;
  }
}

/**
 * Generate embedding for a single text
 */
export async function generateEmbedding(text: string): Promise<EmbeddingResult> {
  return generateEmbeddingHuggingFace(text);
}

/**
 * Generate embeddings for multiple texts (batched)
 */
export async function generateEmbeddingsBatch(
  texts: string[],
  batchSize: number = 10 // Smaller batch for free APIs
): Promise<EmbeddingResult[]> {
  const results: EmbeddingResult[] = [];

  // Hugging Face: Process individually or small batches
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);

      try {
        // Hugging Face can handle multiple inputs
        const response = await axios.post(
          config.huggingface.embeddingAPI,
          {
            inputs: batch,
            model: config.huggingface.embeddingModel,
          },
          {
            headers: {
              'Authorization': `Bearer ${config.huggingface.apiKey}`,
              'Content-Type': 'application/json',
            },
          }
        );

        const embeddings = Array.isArray(response.data) ? response.data : [response.data];
        
        for (let j = 0; j < batch.length; j++) {
          const embedding = Array.isArray(embeddings[j]) ? embeddings[j] : [];
          results.push({
            embedding,
            tokenCount: Math.ceil(batch[j].length / 4),
          });
        }

        logger.debug(`Generated embeddings batch ${i / batchSize + 1} (Hugging Face)`, {
          batchSize: batch.length,
        });

        // Rate limit: delay between batches for free tier
        if (i + batchSize < texts.length) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      } catch (error: any) {
        logger.error('Batch embedding failed (Hugging Face)', {
          error: error.message,
          batchStart: i,
        });

        // Fallback to individual requests
        for (const text of batch) {
          try {
            const result = await generateEmbeddingHuggingFace(text);
            results.push(result);
          } catch (err: any) {
            logger.error('Individual embedding failed', { error: err.message });
            results.push({ embedding: [], tokenCount: 0 });
          }
        }
      }
    }

  return results;
}

/**
 * Calculate cosine similarity between two embeddings
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Embeddings must have the same dimension. Got ${a.length} and ${b.length}`);
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}
