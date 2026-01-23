/**
 * Sample evaluation script for RAG system
 * 
 * This demonstrates how to evaluate answer quality, latency, and costs.
 * Run with: npm run evaluate
 */

import { query } from '../db/client.js';
import { generateAnswer } from '../services/rag.js';
import logger from '../utils/logger.js';

interface EvaluationResult {
  question: string;
  answer: string;
  latencyMs: number;
  tokenCount: number;
  sourcesCount: number;
  avgSimilarity: number;
  potentialHallucination: boolean;
}

/**
 * Sample evaluation questions for a repository
 */
const sampleQuestions = [
  'How do I install this project?',
  'What are the main features?',
  'How do I contribute?',
  'What are the system requirements?',
  'How do I report a bug?',
];

/**
 * Run evaluation on a repository
 */
async function evaluateRepository(repositoryId: number) {
  console.log(`\nEvaluating repository ID: ${repositoryId}\n`);
  
  const results: EvaluationResult[] = [];
  
  for (const question of sampleQuestions) {
    console.log(`Question: ${question}`);
    
    const startTime = Date.now();
    try {
      const response = await generateAnswer(question, repositoryId);
      const latencyMs = Date.now() - startTime;
      
      const avgSimilarity = response.sources.length > 0
        ? response.sources.reduce((sum, s) => sum + s.similarity, 0) / response.sources.length
        : 0;
      
      const result: EvaluationResult = {
        question,
        answer: response.answer,
        latencyMs: response.latencyMs,
        tokenCount: response.tokenCount,
        sourcesCount: response.sources.length,
        avgSimilarity,
        potentialHallucination: response.potentialHallucination || false,
      };
      
      results.push(result);
      
      console.log(`  ✓ Answer length: ${response.answer.length} chars`);
      console.log(`  ✓ Latency: ${response.latencyMs}ms`);
      console.log(`  ✓ Tokens: ${response.tokenCount}`);
      console.log(`  ✓ Sources: ${response.sources.length}`);
      console.log(`  ✓ Avg similarity: ${(avgSimilarity * 100).toFixed(1)}%`);
      console.log(`  ✓ Potential hallucination: ${(response.potentialHallucination || false) ? 'Yes' : 'No'}\n`);
    } catch (error: any) {
      console.error(`  ✗ Error: ${error.message}\n`);
    }
  }
  
  // Calculate aggregate metrics
  const avgLatency = results.reduce((sum, r) => sum + r.latencyMs, 0) / results.length;
  const avgTokens = results.reduce((sum, r) => sum + r.tokenCount, 0) / results.length;
  const avgSources = results.reduce((sum, r) => sum + r.sourcesCount, 0) / results.length;
  const avgSimilarity = results.reduce((sum, r) => sum + r.avgSimilarity, 0) / results.length;
  const hallucinationRate = results.filter(r => r.potentialHallucination).length / results.length;
  
  console.log('\n=== Evaluation Summary ===');
  console.log(`Total questions: ${results.length}`);
  console.log(`Average latency: ${avgLatency.toFixed(0)}ms`);
  console.log(`Average tokens: ${avgTokens.toFixed(0)}`);
  console.log(`Average sources: ${avgSources.toFixed(1)}`);
  console.log(`Average similarity: ${(avgSimilarity * 100).toFixed(1)}%`);
  console.log(`Hallucination rate: ${(hallucinationRate * 100).toFixed(1)}%`);
  
  // Estimate cost
  const totalTokens = results.reduce((sum, r) => sum + r.tokenCount, 0);
  const inputTokens = totalTokens * 0.7;
  const outputTokens = totalTokens * 0.3;
  const cost = (inputTokens / 1000) * 0.01 + (outputTokens / 1000) * 0.03;
  console.log(`Estimated cost: $${cost.toFixed(4)}`);
  
  return results;
}

/**
 * Main execution
 */
async function main() {
  const repositoryId = parseInt(process.argv[2] || '1', 10);
  
  try {
    // Verify repository exists
    const repoCheck = await query(
      'SELECT id, full_name FROM repositories WHERE id = $1',
      [repositoryId]
    );
    
    if (repoCheck.rows.length === 0) {
      console.error(`Repository ID ${repositoryId} not found`);
      process.exit(1);
    }
    
    console.log(`Repository: ${repoCheck.rows[0].full_name}`);
    
    await evaluateRepository(repositoryId);
  } catch (error: any) {
    logger.error('Evaluation failed', { error: error.message });
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

