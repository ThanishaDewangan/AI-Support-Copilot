/**
 * Database seed script
 * 
 * Run with: npm run db:seed
 */

import { query } from './client.js';
import logger from '../utils/logger.js';

async function seed() {
  try {
    logger.info('Seeding database...');
    
    // Insert sample repository (if not exists)
    const repoCheck = await query(
      'SELECT id FROM repositories WHERE full_name = $1',
      ['example/repo']
    );
    
    if (repoCheck.rows.length === 0) {
      await query(
        `INSERT INTO repositories (owner, name, full_name, default_branch)
         VALUES ($1, $2, $3, $4)`,
        ['example', 'repo', 'example/repo', 'main']
      );
      logger.info('Sample repository created');
    } else {
      logger.info('Sample repository already exists');
    }
    
    logger.info('Seeding completed');
  } catch (error: any) {
    logger.error('Seeding failed', { error: error.message });
    process.exit(1);
  }
}

seed();

