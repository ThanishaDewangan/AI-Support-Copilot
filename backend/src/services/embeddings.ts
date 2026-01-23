import { pipeline, Pipeline } from '@xenova/transformers';
import { config } from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * Embedding service using Local Transformers (FREE, NO API NEEDED!)
 * 
 * Provider: @xenova/transformers (runs locally)
 * - Model: sentence-transformers/all-MiniLM-L6-v2
 * - 384 dimensions, good quality
 * - No API calls, no rate limits, completely free!
 */

interface EmbeddingResult {
  embedding: number[];
  tokenCount: number;
}

let embeddingPipeline: Pipeline | null = null;

/**
 * Initialize the embedding pipeline (lazy loading)
 */
async function getEmbeddingPipeline(): Promise<Pipeline> {
  if (!embeddingPipeline) {
    logger.info('Loading embedding model (first time may take a minute)...');
    // Use Xenova model - pre-converted for @xenova/transformers
    const modelName = 'Xenova/all-MiniLM-L6-v2';
    logger.info(`Using model: ${modelName}`);
    try {
      // Add timeout for model loading
      const loadPromise = pipeline(
        'feature-extraction',
        modelName,
        {
          quantized: false, // Use full precision for reliability
          progress_callback: (progress: any) => {
            if (progress.status === 'downloading') {
              logger.info(`Downloading model: ${progress.name} - ${Math.round(progress.progress || 0)}%`);
            }
          }
        }
      );
      
      // 5 minute timeout for model loading
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Model loading timeout after 5 minutes')), 300000);
      });
      
      embeddingPipeline = await Promise.race([loadPromise, timeoutPromise]) as Pipeline;
      logger.info('Embedding model loaded successfully');
    } catch (error: any) {
      logger.error('Failed to load embedding model', { error: error.message });
      throw error;
    }
  }
  return embeddingPipeline;
}

/**
 * Generate embedding using Local Transformers (FREE, NO API!)
 */
async function generateEmbeddingLocal(text: string): Promise<EmbeddingResult> {
  try {
    // Truncate text if too long (model limit is ~512 tokens)
    const maxLength = 2000; // Conservative limit
    const truncatedText = text.length > maxLength ? text.substring(0, maxLength) : text;
    
    const pipe = await getEmbeddingPipeline();
    
    // Add timeout for embedding generation
    const embeddingPromise = pipe(truncatedText, { pooling: 'mean', normalize: true });
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Embedding generation timeout after 30 seconds')), 30000);
    });
    
    const result = await Promise.race([embeddingPromise, timeoutPromise]);
    
    // Convert tensor to array
    const embedding = Array.from(result.data) as number[];

    if (!Array.isArray(embedding) || embedding.length === 0) {
      throw new Error('Invalid embedding response format');
    }

    logger.debug('Generated embedding (Local Transformers)', {
      textLength: text.length,
      truncatedLength: truncatedText.length,
      embeddingLength: embedding.length,
      model: 'Xenova/all-MiniLM-L6-v2',
    });

    return {
      embedding,
      tokenCount: Math.ceil(truncatedText.length / 4), // Rough estimate
    };
  } catch (error: any) {
    logger.error('Local embedding failed', { error: error.message, textLength: text.length });
    throw error;
  }
}

/**
 * Generate embedding for a single text
 */
export async function generateEmbedding(text: string): Promise<EmbeddingResult> {
  return generateEmbeddingLocal(text);
}

/**
 * Generate embeddings for multiple texts (batched)
 */
export async function generateEmbeddingsBatch(
  texts: string[],
  batchSize: number = 10 // Smaller batch for free APIs
): Promise<EmbeddingResult[]> {
  const results: EmbeddingResult[] = [];

  // Local Transformers: Process in batches
  let pipe: Pipeline;
  try {
    pipe = await getEmbeddingPipeline();
    logger.info(`Starting batch processing for ${texts.length} texts`, {
      batchSize,
      totalBatches: Math.ceil(texts.length / batchSize),
    });
  } catch (error: any) {
    logger.error('Failed to initialize embedding pipeline', { error: error.message });
    throw error;
  }
  
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);

    try {
      // Process batch - process each text individually for better error handling
      for (let j = 0; j < batch.length; j++) {
        const text = batch[j];
        const textIndex = i + j;
        
        try {
          // Truncate text if too long
          const maxLength = 2000;
          const truncatedText = text.length > maxLength ? text.substring(0, maxLength) : text;
          
          // Add timeout for each embedding
          const embeddingPromise = pipe(truncatedText, { pooling: 'mean', normalize: true });
          const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => reject(new Error(`Embedding timeout for text ${textIndex}`)), 30000);
          });
          
          const result = await Promise.race([embeddingPromise, timeoutPromise]);
          const embedding = Array.from(result.data) as number[];
          
          if (!Array.isArray(embedding) || embedding.length === 0) {
            logger.warn(`Empty embedding for text at index ${textIndex}`, { textLength: text.length });
            results.push({ embedding: [], tokenCount: 0 });
          } else {
            results.push({
              embedding,
              tokenCount: Math.ceil(truncatedText.length / 4),
            });
          }
        } catch (err: any) {
          logger.error(`Individual embedding failed for text ${textIndex}`, { error: err.message, textLength: text.length });
          results.push({ embedding: [], tokenCount: 0 });
        }
      }

      if ((i / batchSize + 1) % 5 === 0) {
        logger.info(`Generated embeddings batch ${i / batchSize + 1}/${Math.ceil(texts.length / batchSize)}`, {
          batchSize: batch.length,
          totalProcessed: results.length,
          successfulEmbeddings: results.filter(r => r.embedding.length > 0).length,
        });
      }
    } catch (error: any) {
      logger.error('Batch embedding failed (Local Transformers)', {
        error: error.message,
        batchStart: i,
        batchSize: batch.length,
      });

      // Fallback: add empty embeddings for this batch
      for (let j = 0; j < batch.length; j++) {
        results.push({ embedding: [], tokenCount: 0 });
      }
    }
  }
  
  logger.info(`Completed batch processing: ${results.length} embeddings generated`, {
    totalTexts: texts.length,
    successfulEmbeddings: results.filter(r => r.embedding.length > 0).length,
  });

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
