/**
 * Database migration script
 * 
 * Run with: npm run db:migrate
 * 
 * This script executes the entire init.sql file at once, which properly handles
 * multi-line statements like functions and triggers.
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { getClient } from './client.js';
import logger from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function migrate() {
  const client = await getClient();
  
  try {
    logger.info('Running database migrations...');
    logger.info(`Connecting to: ${process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':****@') || 'DATABASE_URL not set'}`);
    
    const sql = readFileSync(join(__dirname, 'init.sql'), 'utf-8');
    
    // Execute the entire SQL file at once
    // PostgreSQL handles multi-line statements correctly when executed as a single query
    await client.query(sql);
    
    logger.info('Migrations completed successfully');
  } catch (error: any) {
    // Check if error is about objects already existing (idempotent migrations)
    const errorMsg = error.message.toLowerCase();
    if (
      errorMsg.includes('already exists') ||
      errorMsg.includes('duplicate key') ||
      (errorMsg.includes('relation') && errorMsg.includes('already exists'))
    ) {
      logger.info('Migrations completed (some objects already exist, which is expected)');
    } else if (errorMsg.includes('extension') && errorMsg.includes('not available')) {
      logger.error('Migration failed: pgvector extension not available', {
        error: error.message,
        hint: 'Make sure you are connecting to Docker PostgreSQL with pgvector, or install pgvector on your local PostgreSQL'
      });
      throw error;
    } else {
      logger.error('Migration failed', { error: error.message });
      throw error;
    }
  } finally {
    client.release();
  }
}

migrate().catch((error) => {
  logger.error('Migration script failed', { error: error.message });
  process.exit(1);
});

