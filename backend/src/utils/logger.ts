import winston from 'winston';

/**
 * Production-grade logging setup
 * 
 * Design decisions:
 * - Separate log levels for different environments
 * - JSON format for production (easier to parse)
 * - Console format for development (human-readable)
 * - Log rotation would be handled by external tools (e.g., logrotate, cloud logging)
 */
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    process.env.NODE_ENV === 'production'
      ? winston.format.json()
      : winston.format.combine(
          winston.format.colorize(),
          winston.format.printf(({ timestamp, level, message, ...meta }) => {
            const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
            return `${timestamp} [${level}]: ${message} ${metaStr}`;
          })
        )
  ),
  defaultMeta: { service: 'ai-copilot-backend' },
  transports: [
    new winston.transports.Console(),
    // In production, add file transports or cloud logging integration
  ],
});

export default logger;

