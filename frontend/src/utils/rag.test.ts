import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSeedVector,
  chunkText,
  cosineSimilarity,
  formatChatAsMarkdown,
  rankChunks,
  searchChunksByText,
  validateUploadFile,
} from './rag';
import type { ChatSession, DocumentChunk } from '../types/research';

test('chunkText returns empty array for blank input', () => {
  assert.deepEqual(chunkText('   \n\t  '), []);
});

test('chunkText splits long text with overlap and preserves offsets', () => {
  const paragraph = 'Vector databases enable fast semantic retrieval across large document collections. ';
  const longText = paragraph.repeat(20);
  const chunks = chunkText(longText, { chunkSize: 300, overlap: 60 });

  assert.ok(chunks.length >= 4, `expected at least 4 chunks, got ${chunks.length}`);
  assert.equal(chunks[0].chunkIndex, 0);
  assert.ok(chunks[0].tokenCount > 0);
  assert.ok(chunks[1].charStart < chunks[0].charEnd, 'consecutive chunks should overlap');
  const prevChar = longText[chunks[1].charStart - 1];
  assert.ok(prevChar === undefined || /\s/.test(prevChar), `chunk 1 should start on a word boundary, got "${chunks[1].content.slice(0, 12)}"`);
  assert.ok(chunks[0].keywords.length === 6, 'should extract up to 6 keywords');
  assert.ok(chunks[0].keywords.includes('databases') || chunks[0].keywords.includes('document'));
});

test('cosineSimilarity computes exact geometric alignment', () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1, 0], [-1, 0]), -1);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([1, 2], [1, 2, 3]), 0);
});

test('rankChunks respects scopeDocId and returns sorted topK matches', () => {
  const chunks: DocumentChunk[] = [
    {
      id: 'c1',
      docId: 'doc_a',
      docTitle: 'RAG Architecture',
      fileName: 'rag.md',
      chunkIndex: 0,
      content: 'Semantic chunking improves citation accuracy and recall in multi-agent systems.',
      charStart: 0,
      charEnd: 79,
      tokenCount: 20,
      embedding: buildSeedVector('Semantic chunking improves citation accuracy recall'),
      vectorMode: 'seed',
      keywords: ['semantic', 'chunking'],
      createdAt: '2026-12-19T00:00:00Z',
    },
    {
      id: 'c2',
      docId: 'doc_b',
      docTitle: 'Hiring Rubric',
      fileName: 'interview.txt',
      chunkIndex: 0,
      content: 'Interview candidates on system design tradeoffs and retrieval evaluation metrics.',
      charStart: 0,
      charEnd: 81,
      tokenCount: 20,
      embedding: buildSeedVector('Interview candidates system design tradeoffs retrieval'),
      vectorMode: 'seed',
      keywords: ['interview', 'candidates'],
      createdAt: '2026-12-19T00:00:00Z',
    },
  ];

  const scoped = rankChunks(chunks, null, 'semantic chunking', 'doc_a', 5);
  assert.equal(scoped.length, 1);
  assert.equal(scoped[0].docId, 'doc_a');

  const global = rankChunks(chunks, null, 'interview rubric', null, 1);
  assert.equal(global.length, 1);
  assert.equal(global[0].docId, 'doc_b');
});

test('searchChunksByText matches substrings across chunks', () => {
  const chunks: DocumentChunk[] = [
    {
      id: 'c1',
      docId: 'doc_a',
      docTitle: 'Latency Study',
      fileName: 'latency.md',
      chunkIndex: 0,
      content: 'Streaming SSE reduces perceived time-to-first-token by 62 percent.',
      charStart: 0,
      charEnd: 66,
      tokenCount: 17,
      embedding: [],
      vectorMode: 'seed',
      keywords: ['streaming', 'sse'],
      createdAt: '2026-12-19T00:00:00Z',
    },
  ];
  const matches = searchChunksByText(chunks, 'time-to-first-token', null);
  assert.equal(matches.length, 1);
  assert.ok(matches[0].matchCount >= 3);
  assert.equal(searchChunksByText(chunks, 'nonexistent-token-xyz', null).length, 0);
});

test('validateUploadFile accepts supported formats and rejects bad files', () => {
  assert.deepEqual(validateUploadFile('paper.pdf', 1024), { ok: true, format: 'pdf' });
  assert.deepEqual(validateUploadFile('notes.MD', 512), { ok: true, format: 'md' });
  assert.deepEqual(validateUploadFile('data.csv', 100), { ok: true, format: 'csv' });
  assert.equal(validateUploadFile('script.exe', 100).ok, false);
  assert.equal(validateUploadFile('empty.txt', 0).ok, false);
  assert.equal(validateUploadFile('huge.pdf', 12 * 1024 * 1024).ok, false);
});

test('formatChatAsMarkdown outputs heading, scope, turns, and citations', () => {
  const session: ChatSession = {
    id: 'chat_1',
    title: 'Q4 Vector Synthesis',
    scopeDocId: 'doc_a',
    createdAt: '2026-12-19T00:00:00Z',
    updatedAt: '2026-12-19T00:01:00Z',
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'Summarize key points',
        timestamp: '2026-12-19T00:00:00Z',
        scopeDocId: 'doc_a',
        scopeLabel: 'rag.md',
        mode: 'sse',
        citations: [],
      },
      {
        id: 'm2',
        role: 'assistant',
        content: 'Key insight: hybrid search outperforms keyword-only retrieval.',
        timestamp: '2026-12-19T00:00:04Z',
        scopeDocId: 'doc_a',
        scopeLabel: 'rag.md',
        mode: 'sse',
        citations: [
          {
            chunkId: 'c1',
            docId: 'doc_a',
            docTitle: 'RAG Architecture',
            fileName: 'rag.md',
            chunkIndex: 0,
            excerpt: 'Hybrid search combines dense vectors and lexical terms.',
            score: 0.91,
            tokenCount: 12,
            matchType: 'hybrid',
          },
        ],
      },
    ],
  };

  const md = formatChatAsMarkdown(session, 'rag.md');
  assert.match(md, /# Q4 Vector Synthesis/);
  assert.match(md, /\*\*Scope:\*\* rag\.md/);
  assert.match(md, /Hybrid search combines dense vectors/);
  assert.match(md, /91%/);
});
