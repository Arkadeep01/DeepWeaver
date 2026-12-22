export type ViewId = 'dashboard' | 'knowledge' | 'chat' | 'inspector' | 'logs';

export type AgentId = 'parser' | 'embedder' | 'retriever' | 'synthesizer';

export type AgentStatus = 'idle' | 'active' | 'complete' | 'error';

export interface AgentStreamState {
  id: AgentId;
  name: string;
  role: string;
  status: AgentStatus;
  progress: number;
  currentTask: string;
  itemsProcessed: number;
  totalItems: number;
  elapsedMs: number;
  lastUpdated: string;
}

export type DocFormat = 'pdf' | 'md' | 'txt' | 'csv' | 'json';

export interface ResearchDocument {
  id: string;
  title: string;
  fileName: string;
  format: DocFormat;
  sizeBytes: number;
  chunkCount: number;
  tokenCount: number;
  vectorDims: number;
  status: 'indexing' | 'ready' | 'error';
  summary: string;
  sourceLabel: string;
  createdAt: string;
}

export interface DocumentChunk {
  id: string;
  docId: string;
  docTitle: string;
  fileName: string;
  chunkIndex: number;
  content: string;
  charStart: number;
  charEnd: number;
  tokenCount: number;
  embedding: number[];
  vectorMode: 'gemini' | 'seed';
  keywords: string[];
  createdAt: string;
}

export interface RetrievedChunk {
  chunkId: string;
  docId: string;
  docTitle: string;
  fileName: string;
  chunkIndex: number;
  excerpt: string;
  score: number;
  tokenCount: number;
  matchType: 'vector' | 'hybrid' | 'lexical';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  scopeDocId: string | null;
  scopeLabel: string;
  streaming?: boolean;
  mode: 'sse' | 'batch';
  citations: RetrievedChunk[];
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  scopeDocId: string | null;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface MemoryItem {
  id: string;
  label: string;
  content: string;
  sourceTitle: string;
  active: boolean;
  createdAt: string;
}

export interface FindingCard {
  id: string;
  title: string;
  summary: string;
  sourceDocs: string[];
  chunkCount: number;
  agentName: string;
  timestamp: string;
  queryPrompt: string;
}

export interface RetrievalLogEntry {
  id: string;
  query: string;
  scopeLabel: string;
  scopeDocId: string | null;
  mode: 'sse' | 'batch';
  totalChunksScanned: number;
  retrieved: RetrievedChunk[];
  agentStages: Array<{
    agent: string;
    detail: string;
    durationMs: number;
  }>;
  latencyMs: number;
  timestamp: string;
}

export interface PromptTemplate {
  id: string;
  label: string;
  prompt: string;
  category: string;
}
