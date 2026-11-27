import fs from 'fs';
import path from 'path';
import { logger } from '../lib/logger';

export interface PolicyChunk {
  source: string;
  text: string;
}

export interface ScoredPolicyChunk extends PolicyChunk {
  score: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'with', 'that', 'this', 'from', 'can', 'not',
  'will', 'have', 'has', 'was', 'were', 'been', 'being', 'into', 'only',
  'your', 'you', 'may', 'all', 'any', 'but', 'than', 'then', 'when', 'what',
]);

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function splitParagraphs(content: string, maxLen = 500): string[] {
  const raw = content
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  for (const para of raw) {
    if (para.length > maxLen) {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      for (let i = 0; i < para.length; i += maxLen) {
        chunks.push(para.slice(i, i + maxLen).trim());
      }
      continue;
    }

    if (!buffer) {
      buffer = para;
    } else if (buffer.length + 2 + para.length <= maxLen) {
      buffer = `${buffer}\n\n${para}`;
    } else {
      chunks.push(buffer);
      buffer = para;
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

export class PolicyService {
  private static chunks: PolicyChunk[] = [];
  private static loaded = false;

  static getPolicyDir(): string {
    const candidates = [
      path.resolve(process.cwd(), 'policy'),
      path.resolve(__dirname, '../../policy'),
      path.resolve(process.cwd(), 'backend/policy'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return candidates[0];
  }

  static loadChunks(forceReload = false): PolicyChunk[] {
    if (this.loaded && !forceReload) {
      return this.chunks;
    }

    const dir = this.getPolicyDir();
    if (!fs.existsSync(dir)) {
      logger.warn({ dir }, 'Policy directory not found');
      this.chunks = [];
      this.loaded = true;
      return this.chunks;
    }

    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
    const loadedChunks: PolicyChunk[] = [];

    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), 'utf-8');
      const parts = splitParagraphs(content, 500);
      for (const text of parts) {
        loadedChunks.push({ source: file, text });
      }
    }

    this.chunks = loadedChunks;
    this.loaded = true;
    return this.chunks;
  }

  static search(category: string, query: string): ScoredPolicyChunk[] {
    const chunks = this.loadChunks();
    if (chunks.length === 0) return [];

    const queryTokens = Array.from(new Set(tokenize(`${category} ${query}`)));
    if (queryTokens.length === 0) {
      return chunks.slice(0, 3).map((c) => ({ ...c, score: 0.1 }));
    }

    const tokenizedDocs = chunks.map((c) => tokenize(`${c.source} ${c.text}`));
    const nDocs = chunks.length;

    const idf = new Map<string, number>();
    for (const term of queryTokens) {
      const df = tokenizedDocs.reduce((acc, doc) => (doc.includes(term) ? acc + 1 : acc), 0);
      idf.set(term, Math.log((nDocs + 1) / (df + 1)) + 1);
    }

    const scored: ScoredPolicyChunk[] = chunks.map((chunk, idx) => {
      const docTokens = tokenizedDocs[idx];
      let score = 0;
      for (const term of queryTokens) {
        const tf = docTokens.filter((t) => t === term).length;
        if (tf > 0) {
          score += tf * (idf.get(term) ?? 1);
        }
      }
      return {
        source: chunk.source,
        text: chunk.text,
        score: Number(score.toFixed(4)),
      };
    });

    const top = scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const results = top.length > 0 ? top : chunks.slice(0, 3).map((c) => ({ ...c, score: 0 }));

    logger.info(
      { sources: results.map((r) => r.source), count: results.length },
      'Policy RAG retrieval executed',
    );

    return results;
  }
}
