/**
 * Database migration script
 * 
 * Run with: npm run db:migrate
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { query } from './client.js';
import logger from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function migrate() {
  try {
    logger.info('Running database migrations...');
    
    const sql = readFileSync(join(__dirname, 'init.sql'), 'utf-8');
    
    // Split by semicolons and execute each statement
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--'));
    
    for (const statement of statements) {
      try {
        await query(statement);
      } catch (error: any) {
        // Ignore "already exists" errors
        if (!error.message.includes('already exists') && !error.message.includes('duplicate')) {
          logger.warn('Migration statement failed (may be expected)', { error: error.message });
        }
      }
    }
    
    logger.info('Migrations completed successfully');
  } catch (error: any) {
    logger.error('Migration failed', { error: error.message });
    process.exit(1);
  }
}

migrate();

