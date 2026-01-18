/**
 * Text chunking strategy for RAG
 * 
 * Design decisions:
 * 1. Chunk size: 1000 characters
 *   - Balance between context preservation and retrieval precision
 *   - Smaller chunks = better precision but may lose context
 *   - Larger chunks = more context but lower precision
 *   - 1000 chars ≈ 200-250 tokens, fits well in embedding model context
 * 
 * 2. Overlap: 200 characters
 *   - Prevents important information at chunk boundaries from being lost
 *   - Ensures continuity for multi-part answers
 *   - Tradeoff: Slightly more storage and embedding costs
 * 
 * 3. Code block handling:
 *   - Preserve code blocks as single units (don't split mid-block)
 *   - Code is often self-contained and splitting breaks syntax
 *   - Markdown code fences are detected and preserved
 * 
 * 4. Sentence boundaries:
 *   - Prefer splitting at sentence ends for better semantic coherence
 *   - Fallback to word boundaries if needed
 */

interface Chunk {
  text: string;
  startIndex: number;
  endIndex: number;
  metadata?: Record<string, any>;
}

/**
 * Split text into chunks with overlap, preserving code blocks
 */
export function chunkText(
  text: string,
  chunkSize: number = 1000,
  chunkOverlap: number = 200
): Chunk[] {
  if (text.length <= chunkSize) {
    return [{ text, startIndex: 0, endIndex: text.length }];
  }

  const chunks: Chunk[] = [];
  let currentIndex = 0;

  while (currentIndex < text.length) {
    const endIndex = Math.min(currentIndex + chunkSize, text.length);
    let chunkEnd = endIndex;

    // If not at the end of text, try to find a good split point
    if (endIndex < text.length) {
      // First, check if we're in a code block
      const beforeChunk = text.substring(0, currentIndex);
      const codeBlockStart = beforeChunk.lastIndexOf('```');
      const codeBlockEnd = text.indexOf('```', currentIndex);
      
      // If we're inside a code block, extend to end of block
      if (codeBlockStart !== -1 && codeBlockEnd !== -1 && codeBlockEnd > currentIndex) {
        const codeBlockEndPos = text.indexOf('\n', codeBlockEnd + 3);
        if (codeBlockEndPos !== -1 && codeBlockEndPos <= currentIndex + chunkSize * 1.5) {
          chunkEnd = codeBlockEndPos + 1;
        }
      } else {
        // Try to split at sentence boundary
        const sentenceEnd = findSentenceEnd(text, currentIndex, endIndex);
        if (sentenceEnd > currentIndex + chunkSize * 0.5) {
          chunkEnd = sentenceEnd;
        } else {
          // Fallback to word boundary
          const wordEnd = findWordEnd(text, currentIndex, endIndex);
          if (wordEnd > currentIndex + chunkSize * 0.5) {
            chunkEnd = wordEnd;
          }
        }
      }
    }

    const chunkText = text.substring(currentIndex, chunkEnd).trim();
    if (chunkText.length > 0) {
      chunks.push({
        text: chunkText,
        startIndex: currentIndex,
        endIndex: chunkEnd,
      });
    }

    // Move to next chunk with overlap
    currentIndex = Math.max(chunkEnd - chunkOverlap, currentIndex + 1);
    
    // Safety check to prevent infinite loops
    if (currentIndex === chunks[chunks.length - 1]?.startIndex) {
      currentIndex = chunkEnd;
    }
  }

  return chunks;
}

/**
 * Find the end of a sentence (period, exclamation, question mark followed by space)
 */
function findSentenceEnd(text: string, start: number, maxEnd: number): number {
  const sentenceEndRegex = /[.!?]\s+/g;
  sentenceEndRegex.lastIndex = start;
  
  const match = sentenceEndRegex.exec(text);
  if (match && match.index < maxEnd) {
    return match.index + match[0].length;
  }
  
  return maxEnd;
}

/**
 * Find the end of a word (whitespace)
 */
function findWordEnd(text: string, start: number, maxEnd: number): number {
  const wordEndRegex = /\s+/g;
  wordEndRegex.lastIndex = start;
  
  const match = wordEndRegex.exec(text);
  if (match && match.index < maxEnd) {
    return match.index + match[0].length;
  }
  
  return maxEnd;
}

/**
 * Extract code blocks from text for special handling
 */
export function extractCodeBlocks(text: string): Array<{ start: number; end: number; language?: string }> {
  const codeBlocks: Array<{ start: number; end: number; language?: string }> = [];
  const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
  
  let match;
  while ((match = codeBlockRegex.exec(text)) !== null) {
    codeBlocks.push({
      start: match.index,
      end: match.index + match[0].length,
      language: match[1],
    });
  }
  
  return codeBlocks;
}

