import { generateEmbedding } from './services/embeddings.js';
import logger from './utils/logger.js';

async function testEmbedding() {
  try {
    console.log('Testing embedding generation...');
    const testText = 'This is a simple test text for embedding generation.';
    console.log('Input text:', testText);
    
    const result = await generateEmbedding(testText);
    console.log('Embedding result:', {
      embeddingLength: result.embedding.length,
      tokenCount: result.tokenCount,
      firstFewValues: result.embedding.slice(0, 5)
    });
    
    console.log('Embedding generation successful!');
  } catch (error: any) {
    console.error('Embedding generation failed:', error.message);
    console.error('Stack:', error.stack);
  }
  
  process.exit(0);
}

testEmbedding();