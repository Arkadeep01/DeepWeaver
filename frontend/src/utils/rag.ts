import type { ChatSession, DocFormat, DocumentChunk, RetrievedChunk } from '../types/research';

export const ALLOWED_EXTENSIONS: Record<string, DocFormat> = {
  '.pdf': 'pdf',
  '.md': 'md',
  '.markdown': 'md',
  '.txt': 'txt',
  '.csv': 'csv',
  '.json': 'json',
};

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

export const FIRESTORE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export interface ChunkOptions {
  chunkSize?: number;
  overlap?: number;
}

export interface ChunkDraft {
  chunkIndex: number;
  content: string;
  charStart: number;
  charEnd: number;
  tokenCount: number;
  keywords: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'can', 'will', 'into',
  'over', 'also', 'more', 'than', 'then', 'when', 'what', 'which', 'their',
  'there', 'about', 'would', 'could', 'should', 'these', 'those', 'being',
  'been', 'each', 'some', 'such', 'only', 'both', 'most', 'very', 'just',
  'does', 'did', 'its', 'our', 'all', 'any', 'out', 'use', 'used', 'using',
]);

export function safeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'item';
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`;
}

export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

export function extractKeywords(text: string, limit = 6): string[] {
  const counts = new Map<string, number>();
  const tokens = text.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) ?? [];
  for (const token of tokens) {
    if (STOP_WORDS.has(token)) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    normSq += vec[i] * vec[i];
  }
  if (normSq === 0) return vec.map(() => 0);
  const inv = 1 / Math.sqrt(normSq);
  return vec.map((v) => Number((v * inv).toFixed(5)));
}

/**
 * Deterministic hashed lexical vector used exclusively for pre-loaded seed
 * demo chunks (live uploaded files & queries use Gemini gemini-embedding-2).
 */
export function buildSeedVector(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  for (const token of tokens) {
    if (STOP_WORDS.has(token)) continue;
    let hash = 2166136261;
    for (let i = 0; i < token.length; i += 1) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }
  return normalizeVector(vec);
}

export function chunkText(rawText: string, options: ChunkOptions = {}): ChunkDraft[] {
  const chunkSize = Math.max(120, Math.min(2400, options.chunkSize ?? 640));
  const overlap = Math.max(0, Math.min(Math.floor(chunkSize / 2), options.overlap ?? 100));
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  if (normalized.length <= chunkSize) {
    return [
      {
        chunkIndex: 0,
        content: normalized,
        charStart: 0,
        charEnd: normalized.length,
        tokenCount: estimateTokens(normalized),
        keywords: extractKeywords(normalized),
      },
    ];
  }

  const chunks: ChunkDraft[] = [];
  let start = 0;
  let index = 0;

  while (start < normalized.length) {
    let end = Math.min(normalized.length, start + chunkSize);

    if (end < normalized.length) {
      // Prefer snapping backward to a paragraph, sentence, or whitespace boundary
      const windowStart = Math.max(start + Math.floor(chunkSize * 0.6), start + 1);
      const slice = normalized.slice(windowStart, end);
      const paraBreak = slice.lastIndexOf('\n\n');
      const lineBreak = slice.lastIndexOf('\n');
      const sentBreak = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
      const spaceBreak = slice.lastIndexOf(' ');

      if (paraBreak > 0) {
        end = windowStart + paraBreak;
      } else if (sentBreak > 0) {
        end = windowStart + sentBreak + 1;
      } else if (lineBreak > 0) {
        end = windowStart + lineBreak;
      } else if (spaceBreak > 0) {
        end = windowStart + spaceBreak;
      }
    }

    const content = normalized.slice(start, end).trim();
    if (content.length > 0) {
      chunks.push({
        chunkIndex: index,
        content,
        charStart: start,
        charEnd: end,
        tokenCount: estimateTokens(content),
        keywords: extractKeywords(content),
      });
      index += 1;
    }

    if (end >= normalized.length) break;
    let nextStart = end - overlap;
    if (nextStart <= start) {
      nextStart = end;
    } else if (nextStart > 0 && !/\s/.test(normalized[nextStart - 1])) {
      const nextSpace = normalized.indexOf(' ', nextStart);
      const nextNewline = normalized.indexOf('\n', nextStart);
      const candidates = [nextSpace, nextNewline].filter((i) => i !== -1 && i < end);
      if (candidates.length > 0) {
        nextStart = Math.min(...candidates) + 1;
      }
    }
    start = nextStart;
  }

  return chunks;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  const raw = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(-1, Math.min(1, raw));
}

function lexicalOverlapScore(queryText: string, content: string): number {
  const qTerms = (queryText.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).filter(
    (t) => !STOP_WORDS.has(t),
  );
  if (!qTerms.length) return 0;
  const lower = content.toLowerCase();
  let hits = 0;
  const unique = new Set(qTerms);
  for (const term of unique) {
    if (lower.includes(term)) hits += 1;
  }
  const exactPhraseBonus = queryText.trim().length > 4 && lower.includes(queryText.trim().toLowerCase()) ? 0.25 : 0;
  return Math.min(1, hits / unique.size + exactPhraseBonus);
}

export function makeExcerpt(content: string, maxLen = 220): string {
  const compact = content.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen).trim()}...`;
}

export function rankChunks(
  chunks: DocumentChunk[],
  queryVector: number[] | null,
  queryText: string,
  scopeDocId: string | null,
  topK = 5,
): RetrievedChunk[] {
  const pool = scopeDocId ? chunks.filter((c) => c.docId === scopeDocId) : chunks;
  if (!pool.length) return [];

  const scored = pool.map((chunk) => {
    const lex = lexicalOverlapScore(queryText, chunk.content);
    const hasCompatibleVector =
      queryVector !== null &&
      queryVector.length > 0 &&
      chunk.embedding.length === queryVector.length &&
      chunk.vectorMode === 'gemini';

    let score = lex;
    let matchType: RetrievedChunk['matchType'] = 'lexical';

    if (hasCompatibleVector && queryVector) {
      const vecScore = Math.max(0, cosineSimilarity(queryVector, chunk.embedding));
      score = vecScore * 0.72 + lex * 0.28;
      matchType = lex > 0.1 ? 'hybrid' : 'vector';
    } else if (chunk.vectorMode === 'seed' && queryText.trim().length > 0) {
      const seedQueryVec = buildSeedVector(queryText, chunk.embedding.length || 64);
      const vecScore = Math.max(0, cosineSimilarity(seedQueryVec, chunk.embedding));
      score = vecScore * 0.45 + lex * 0.55;
      matchType = vecScore > 0 && lex > 0 ? 'hybrid' : vecScore > 0 ? 'vector' : 'lexical';
    }

    return {
      chunkId: chunk.id,
      docId: chunk.docId,
      docTitle: chunk.docTitle,
      fileName: chunk.fileName,
      chunkIndex: chunk.chunkIndex,
      excerpt: makeExcerpt(chunk.content, 240),
      score: Number(Math.max(0, Math.min(1, score)).toFixed(4)),
      tokenCount: chunk.tokenCount,
      matchType,
    };
  });

  return scored
    .sort((a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex)
    .slice(0, Math.max(1, topK));
}

export function searchChunksByText(
  chunks: DocumentChunk[],
  query: string,
  docIdFilter: string | null,
): Array<{ chunk: DocumentChunk; matchCount: number }> {
  const pool = docIdFilter ? chunks.filter((c) => c.docId === docIdFilter) : chunks;
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return pool.map((chunk) => ({ chunk, matchCount: 0 }));
  }
  const terms = trimmed.split(/\s+/).filter(Boolean);

  return pool
    .map((chunk) => {
      const hay = `${chunk.content} ${chunk.docTitle} ${chunk.fileName} ${chunk.keywords.join(' ')}`.toLowerCase();
      let matchCount = 0;
      if (hay.includes(trimmed)) matchCount += 3;
      for (const t of terms) {
        if (hay.includes(t)) matchCount += 1;
      }
      return { chunk, matchCount };
    })
    .filter((entry) => entry.matchCount > 0)
    .sort((a, b) => b.matchCount - a.matchCount || a.chunk.chunkIndex - b.chunk.chunkIndex);
}

export function validateUploadFile(
  fileName: string,
  sizeBytes: number,
): { ok: true; format: DocFormat } | { ok: false; error: string } {
  const lower = fileName.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
  const format = ALLOWED_EXTENSIONS[ext];
  if (!format) {
    return {
      ok: false,
      error: `Unsupported file type "${ext || 'unknown'}". Upload PDF, Markdown (.md), TXT, CSV, or JSON files.`,
    };
  }
  if (sizeBytes <= 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'File exceeds the 8 MB limit.' };
  }
  return { ok: true, format };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatChatAsMarkdown(session: ChatSession, scopeLabel: string): string {
  const lines: string[] = [
    `# ${session.title}`,
    '',
    `- **Workspace:** DeepWeaver`,
    `- **Scope:** ${scopeLabel}`,
    `- **Exported:** ${new Date().toISOString()}`,
    `- **Messages:** ${session.messages.length}`,
    '',
    '---',
    '',
  ];

  for (const msg of session.messages) {
    const speaker = msg.role === 'user' ? 'User' : 'DeepWeaver Agents';
    const modeTag = msg.role === 'assistant' ? ` · ${msg.mode === 'sse' ? 'SSE Stream' : 'Batch'}` : '';
    lines.push(`## ${speaker} (${msg.timestamp}${modeTag})`);
    lines.push('');
    lines.push(msg.content);
    if (msg.citations.length > 0) {
      lines.push('');
      lines.push('**Retrieved Sources:**');
      for (const c of msg.citations) {
        lines.push(`- \`${c.fileName}\` (chunk #${c.chunkIndex + 1}, score ${(c.score * 100).toFixed(0)}%): ${c.excerpt}`);
      }
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}
