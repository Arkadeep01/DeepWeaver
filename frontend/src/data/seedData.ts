import type {
  AgentStreamState,
  ChatSession,
  DocumentChunk,
  FindingCard,
  MemoryItem,
  PromptTemplate,
  ResearchDocument,
  RetrievalLogEntry,
} from '../types/research';
import { buildSeedVector, chunkText, estimateTokens } from '../utils/rag';

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'tpl_summarize',
    label: 'Summarize key points',
    category: 'Synthesis',
    prompt: 'Summarize the key points, primary metrics, and concrete conclusions across the selected scope with citations.',
  },
  {
    id: 'tpl_interview',
    label: 'Interview Q&A insights',
    category: 'Analysis',
    prompt: 'Extract interview Q&A insights, recurring stakeholder concerns, decision criteria, and notable quotes with source citations.',
  },
  {
    id: 'tpl_compare',
    label: 'Compare across sources',
    category: 'Cross-Doc',
    prompt: 'Compare findings across the retrieved documents in a clean Markdown table highlighting agreements, tensions, and open questions.',
  },
  {
    id: 'tpl_risks',
    label: 'Extract risks & gaps',
    category: 'Audit',
    prompt: 'Identify technical risks, methodology limitations, missing evidence, and recommended follow-up research steps.',
  },
];

interface RawSeedDoc {
  id: string;
  title: string;
  fileName: string;
  format: ResearchDocument['format'];
  sourceLabel: string;
  summary: string;
  createdAt: string;
  content: string;
}

const RAW_SEED_DOCS: RawSeedDoc[] = [
  {
    id: 'doc_retrieval_bench',
    title: 'Hybrid Retrieval Latency Benchmark',
    fileName: 'hybrid-retrieval-benchmark.md',
    format: 'md',
    sourceLabel: 'Systems Lab · Q4 Report',
    summary: 'Evaluation of dense vector cosine similarity paired with lexical overlap scoring across 120k indexed chunks.',
    createdAt: '2026-12-16T09:15:00Z',
    content: `# Hybrid Retrieval Latency Benchmark (Q4)

## Executive Summary
Across 120,000 indexed enterprise research chunks, hybrid ranking (72% dense embedding cosine similarity + 28% lexical term overlap) raised top-5 recall from 0.74 to 0.91 while keeping p95 retrieval latency below 68 ms. Pure keyword search missed conceptual paraphrases in 31% of synthesis queries, whereas pure vector search struggled with exact acronym and SKU lookups.

## Chunk Size & Overlap Sweep
Testing chunk windows of 320, 640, and 1,100 characters revealed a sharp accuracy peak at 640 characters with 100-character overlap. Smaller 320-character fragments broke multi-sentence arguments across chunk boundaries, forcing the synthesizer agent to stitch incomplete clauses. Larger 1,100-character blocks diluted embedding specificity and raised token overhead by 44% per prompt.

## Streaming vs Batch UX Study
Enabling Server-Sent Events (SSE) cut median perceived time-to-first-token from 3.4 seconds (batch) to 410 milliseconds. Researchers preferred SSE mode during exploratory synthesis because they could verify source alignment early and abort off-topic prompts before completion. Batch mode remained useful for structured JSON exports and automated audit runs.`,
  },
  {
    id: 'doc_interview_synthesis',
    title: 'Staff Researcher Interview Transcripts',
    fileName: 'researcher-interviews-2026.txt',
    format: 'txt',
    sourceLabel: 'User Research · 14 Interviews',
    summary: 'Qualitative Q&A transcripts covering citation trust, scoped vs global querying, and persistent research memory workflows.',
    createdAt: '2026-12-17T14:40:00Z',
    content: `Interview Synthesis — 14 Staff Researchers & Policy Analysts

Q: What breaks trust fastest in an automated research assistant?
A (Participant R03, Principal Analyst): When a summary paraphrases a metric without showing the exact chunk or filename it pulled from. If I cannot inspect the underlying paragraph and check the similarity score in two clicks, I re-read the whole PDF manually.

Q: How do you decide between scoped single-document chat and global search?
A (Participant R07, Technical Program Lead): Early in a review I scope to one contract or RFC so nothing from older drafts bleeds into the answer. Once I understand each source, I flip to global mode to catch contradictions across architecture specs and customer interviews.

Q: What belongs in persistent research memory?
A (Participant R11, Biotech Strategist): Short, verified constraints—things like study sample size definitions, glossary terms, and active hypotheses. Researchers explicitly reject black-box memory that silently modifies answers without letting them toggle individual memory notes on or off.

Q: Which export format integrates cleanly into your team workflow?
A (Participant R09, Research Operations): Plain Markdown with a metadata header, timestamps, and cited source excerpts. It drops straight into Git repos, Notion pages, and engineering design docs without broken formatting.`,
  },
  {
    id: 'doc_multi_agent_spec',
    title: 'Four-Stage Research Pipeline Notes',
    fileName: 'pipeline-architecture.md',
    format: 'md',
    sourceLabel: 'Engineering Spec',
    summary: 'Contract between Parser, Embedder, Retriever, and Synthesizer agents plus document hygiene and metadata rules.',
    createdAt: '2026-12-18T11:05:00Z',
    content: `# Four-Stage Multi-Agent Research Pipeline

## Agent Roles & Handoffs
1. Parser & Chunker Agent: Normalizes PDF, Markdown, TXT, CSV, and JSON uploads into clean text, splits along paragraph and sentence boundaries with overlap, and records character offsets and extracted keywords.
2. Vector Embedder Agent: Sends chunk batches to the embedding model, normalizes vector norms to unit length, and writes compact vector arrays alongside document metadata for persistent storage.
3. Retriever Agent: Enforces scoped or global pool filtering before ranking chunks by cosine similarity and lexical overlap. Every query writes a full retrieval log capturing chunk IDs, source filenames, and scores.
4. Synthesizer Agent: Combines top-ranked chunks, active user memory toggles, and recent conversation turns to generate grounded Markdown answers via live SSE streaming or single-shot batch delivery.

## Key Risks & Gaps
- Scanned PDFs with low-contrast tables can drop numeric column alignment during extraction unless validated with human spot-checks in the Chunk Inspector.
- Mixing older embedding dimensions with newer models degrades cosine comparisons; each chunk tracks vectorMode and dimensionality to isolate incompatible comparisons.
- Unbounded global queries across thousands of stale drafts increase context noise—archiving obsolete documents or scoping by target file preserves synthesis precision.`,
  },
];

export function createInitialSeedData(): {
  documents: ResearchDocument[];
  chunks: DocumentChunk[];
  memory: MemoryItem[];
  findings: FindingCard[];
  sessions: ChatSession[];
  logs: RetrievalLogEntry[];
  agents: AgentStreamState[];
} {
  const documents: ResearchDocument[] = [];
  const chunks: DocumentChunk[] = [];

  for (const doc of RAW_SEED_DOCS) {
    const drafts = chunkText(doc.content, { chunkSize: 560, overlap: 90 });
    const docTokens = estimateTokens(doc.content);
    documents.push({
      id: doc.id,
      title: doc.title,
      fileName: doc.fileName,
      format: doc.format,
      sizeBytes: new TextEncoder().encode(doc.content).length,
      chunkCount: drafts.length,
      tokenCount: docTokens,
      vectorDims: 64,
      status: 'ready',
      summary: doc.summary,
      sourceLabel: doc.sourceLabel,
      createdAt: doc.createdAt,
    });

    for (const draft of drafts) {
      chunks.push({
        id: `${doc.id}_c${draft.chunkIndex}`,
        docId: doc.id,
        docTitle: doc.title,
        fileName: doc.fileName,
        chunkIndex: draft.chunkIndex,
        content: draft.content,
        charStart: draft.charStart,
        charEnd: draft.charEnd,
        tokenCount: draft.tokenCount,
        embedding: buildSeedVector(draft.content, 64),
        vectorMode: 'seed',
        keywords: draft.keywords,
        createdAt: doc.createdAt,
      });
    }
  }

  const memory: MemoryItem[] = [
    {
      id: 'mem_chunk_window',
      label: 'Optimal chunking window',
      content: 'Prefer 640-character chunks with 100-character overlap to keep multi-sentence claims intact.',
      sourceTitle: 'hybrid-retrieval-benchmark.md',
      active: true,
      createdAt: '2026-12-16T10:00:00Z',
    },
    {
      id: 'mem_citation_rule',
      label: 'Citation verification norm',
      content: 'Always pair synthesized claims with exact filename, chunk number, and similarity score.',
      sourceTitle: 'researcher-interviews-2026.txt',
      active: true,
      createdAt: '2026-12-17T15:10:00Z',
    },
    {
      id: 'mem_export_format',
      label: 'Team handoff format',
      content: 'Research summaries should export cleanly as Markdown (.md) with metadata headers.',
      sourceTitle: 'researcher-interviews-2026.txt',
      active: false,
      createdAt: '2026-12-17T16:20:00Z',
    },
  ];

  const findings: FindingCard[] = [
    {
      id: 'find_hybrid_recall',
      title: 'Hybrid retrieval lifted top-5 recall from 74% to 91%',
      summary: 'Combining dense cosine similarity (0.72) with lexical overlap (0.28) fixed acronym misses while preserving semantic matching under 68 ms.',
      sourceDocs: ['hybrid-retrieval-benchmark.md'],
      chunkCount: 3,
      agentName: 'Retriever Agent',
      timestamp: '2026-12-16T09:20:00Z',
      queryPrompt: 'Summarize the retrieval latency benchmark and optimal chunk size.',
    },
    {
      id: 'find_trust_gaps',
      title: 'Researchers demand two-click chunk inspection',
      summary: 'Across 14 interviews, trust dropped immediately when summaries hid original chunk excerpts, similarity scores, or memory toggle controls.',
      sourceDocs: ['researcher-interviews-2026.txt'],
      chunkCount: 4,
      agentName: 'Synthesizer Agent',
      timestamp: '2026-12-17T14:52:00Z',
      queryPrompt: 'Extract interview Q&A insights about researcher trust and scoped queries.',
    },
    {
      id: 'find_sse_latency',
      title: 'SSE streaming cut perceived first-token wait by 88%',
      summary: 'Streaming moved time-to-first-token from 3.4s batch delay down to 410ms, letting analysts validate citations early in the response.',
      sourceDocs: ['hybrid-retrieval-benchmark.md', 'pipeline-architecture.md'],
      chunkCount: 3,
      agentName: 'Synthesizer Agent',
      timestamp: '2026-12-18T11:30:00Z',
      queryPrompt: 'Compare streaming SSE mode against batch delivery across all sources.',
    },
  ];

  const firstCitations = chunks.slice(0, 2).map((c, idx) => ({
    chunkId: c.id,
    docId: c.docId,
    docTitle: c.docTitle,
    fileName: c.fileName,
    chunkIndex: c.chunkIndex,
    excerpt: c.content.slice(0, 200).replace(/\s+/g, ' '),
    score: idx === 0 ? 0.91 : 0.84,
    tokenCount: c.tokenCount,
    matchType: 'hybrid' as const,
  }));

  const sessions: ChatSession[] = [
    {
      id: 'sess_q4_overview',
      title: 'Hybrid retrieval & trust takeaways',
      scopeDocId: null,
      createdAt: '2026-12-18T11:25:00Z',
      updatedAt: '2026-12-18T11:28:00Z',
      messages: [
        {
          id: 'msg_seed_u1',
          role: 'user',
          content: 'Summarize key points on chunk sizing and why hybrid search outperforms keyword-only retrieval.',
          timestamp: '2026-12-18T11:25:00Z',
          scopeDocId: null,
          scopeLabel: 'Global (All documents)',
          mode: 'sse',
          citations: [],
        },
        {
          id: 'msg_seed_a1',
          role: 'assistant',
          content: `### Key Takeaways

- **Hybrid ranking gains:** Weighting dense embedding similarity at 72% with lexical term overlap at 28% lifted top-5 recall from **0.74 to 0.91** while holding p95 latency under **68 ms** [hybrid-retrieval-benchmark.md · chunk #1].
- **Optimal chunk geometry:** A **640-character** window with **100-character overlap** avoided splitting multi-sentence claims while limiting prompt token growth [hybrid-retrieval-benchmark.md · chunk #2].
- **Why pure methods fall short:** Keyword-only search missed conceptual paraphrases in **31%** of queries, while pure vector search struggled on exact acronyms and SKUs [hybrid-retrieval-benchmark.md · chunk #1].`,
          timestamp: '2026-12-18T11:25:04Z',
          scopeDocId: null,
          scopeLabel: 'Global (All documents)',
          mode: 'sse',
          citations: firstCitations,
        },
      ],
    },
  ];

  const logs: RetrievalLogEntry[] = [
    {
      id: 'log_seed_1',
      query: 'Summarize key points on chunk sizing and why hybrid search outperforms keyword-only retrieval.',
      scopeLabel: 'Global (All documents)',
      scopeDocId: null,
      mode: 'sse',
      totalChunksScanned: chunks.length,
      retrieved: firstCitations,
      agentStages: [
        { agent: 'Retriever Agent', detail: `Scanned ${chunks.length} chunks across ${documents.length} docs`, durationMs: 42 },
        { agent: 'Vector Embedder Agent', detail: 'Generated 64-dim unit query vector', durationMs: 118 },
        { agent: 'Synthesizer Agent', detail: 'Streamed grounded synthesis via SSE', durationMs: 1420 },
      ],
      latencyMs: 1580,
      timestamp: '2026-12-18T11:25:04Z',
    },
  ];

  const agents: AgentStreamState[] = [
    {
      id: 'parser',
      name: 'Parser & Chunker',
      role: 'Multi-format ingestion & overlap splitting',
      status: 'complete',
      progress: 100,
      currentTask: `Indexed ${documents.length} sources into ${chunks.length} chunks`,
      itemsProcessed: chunks.length,
      totalItems: chunks.length,
      elapsedMs: 185,
      lastUpdated: '2026-12-18T11:05:00Z',
    },
    {
      id: 'embedder',
      name: 'Vector Embedder',
      role: '64-dim normalized semantic vectors',
      status: 'complete',
      progress: 100,
      currentTask: `${chunks.length} vectors ready in index`,
      itemsProcessed: chunks.length,
      totalItems: chunks.length,
      elapsedMs: 410,
      lastUpdated: '2026-12-18T11:05:02Z',
    },
    {
      id: 'retriever',
      name: 'Retriever Agent',
      role: 'Scoped/global cosine & lexical ranking',
      status: 'complete',
      progress: 100,
      currentTask: `Last scan matched ${firstCitations.length} of ${chunks.length} chunks`,
      itemsProcessed: firstCitations.length,
      totalItems: chunks.length,
      elapsedMs: 42,
      lastUpdated: '2026-12-18T11:25:01Z',
    },
    {
      id: 'synthesizer',
      name: 'Synthesizer Agent',
      role: 'SSE streaming & batch grounded answers',
      status: 'complete',
      progress: 100,
      currentTask: 'Ready for next scoped or global query',
      itemsProcessed: 1,
      totalItems: 1,
      elapsedMs: 1420,
      lastUpdated: '2026-12-18T11:25:04Z',
    },
  ];

  return { documents, chunks, memory, findings, sessions, logs, agents };
}
