#!/usr/bin/env node

// Simple ingestion test script
const axios = require('axios');

async function testIngestion() {
  try {
    console.log('Testing repository ingestion...');
    
    const response = await axios.post('http://localhost:3002/api/ingest', {
      owner: 'ThanishaDewangan',
      name: 'voice_bot',
      incremental: false,
      githubToken: process.env.GITHUB_TOKEN
    }, {
      timeout: 300000, // 5 minute timeout
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    console.log('Ingestion response:', response.data);
  } catch (error) {
    console.error('Ingestion failed:', error.response?.data || error.message);
  }
}

testIngestion();