import { ingestRepository } from '../services/github-ingestion.js';
import { generateEmbedding } from '../services/embeddings.js';
import logger from '../utils/logger.js';

async function testIngestion() {
  try {
    console.log('Testing embedding generation...');
    const testText = 'This is a test text for embedding generation.';
    const embedding = await generateEmbedding(testText);
    console.log('Embedding generated successfully:', {
      length: embedding.embedding.length,
      tokenCount: embedding.tokenCount
    });

    console.log('Testing repository ingestion...');
    const result = await ingestRepository(
      { owner: 'ThanishaDewangan', name: 'voice_bot' },
      process.env.GITHUB_TOKEN!,
      false // Full ingestion
    );
    
    console.log('Ingestion completed:', result);
  } catch (error: any) {
    console.error('Test failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

testIngestion();