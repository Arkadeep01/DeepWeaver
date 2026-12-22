import { Component, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { createInitialSeedData } from './data/seedData';
import type {
  AgentId,
  AgentStreamState,
  ChatMessage,
  ChatSession,
  DocumentChunk,
  FindingCard,
  MemoryItem,
  ResearchDocument,
  RetrievalLogEntry,
  ViewId,
} from './types/research';
import { chunkText, estimateTokens, rankChunks, safeId, validateUploadFile } from './utils/rag';
import { BrandLogo } from './components/BrandLogo';
import { IntroOverlay } from './components/IntroOverlay';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { ResearchChatView } from './components/ResearchChatView';
import { ChunkInspectorView } from './components/ChunkInspectorView';
import { RetrievalLogsView } from './components/RetrievalLogsView';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { resolveThemeId, THEME_STORAGE_KEY, type ThemeId } from './utils/theme';

const STORAGE_KEY = 'cobalt_index_workspace_v2';

interface LocalWorkspaceState {
  documents: ResearchDocument[];
  chunks: DocumentChunk[];
  memory: MemoryItem[];
  findings: FindingCard[];
  sessions: ChatSession[];
  logs: RetrievalLogEntry[];
}

function loadLocalWorkspace(): LocalWorkspaceState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalWorkspaceState>;
      if (Array.isArray(parsed.documents) && Array.isArray(parsed.chunks) && Array.isArray(parsed.sessions)) {
        return {
          documents: parsed.documents,
          chunks: parsed.chunks,
          memory: Array.isArray(parsed.memory) ? parsed.memory : [],
          findings: Array.isArray(parsed.findings) ? parsed.findings : [],
          sessions: parsed.sessions,
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        };
      }
    }
  } catch {
    // ignore storage read error and fall back to deterministic seed
  }
  const seed = createInitialSeedData();
  return {
    documents: seed.documents,
    chunks: seed.chunks,
    memory: seed.memory,
    findings: seed.findings,
    sessions: seed.sessions,
    logs: seed.logs,
  };
}

class WorkspaceErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Workspace boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-center">
          <div className="max-w-md rounded-xl border border-red-500/30 bg-panel p-6 space-y-3">
            <h1 className="font-display text-xl font-semibold text-[#F0F6FC]">Something went wrong</h1>
            <p className="text-xs text-[#94A3B8]">{this.state.message || 'An unexpected UI error occurred.'}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover"
            >
              Recover workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function buildTitleFromFile(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  return withoutExt.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 120) || fileName;
}

function DeepWeaverWorkspace() {
  const initialSeed = useMemo(() => createInitialSeedData(), []);
  const shouldSkipIntro = useMemo(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
    return false;
  }, []);

  const [showIntro, setShowIntro] = useState(!shouldSkipIntro);
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(() => {
    try {
      return resolveThemeId(window.localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return 'blue';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Workspace data
  const [documents, setDocuments] = useState<ResearchDocument[]>(() => loadLocalWorkspace().documents);
  const [chunks, setChunks] = useState<DocumentChunk[]>(() => loadLocalWorkspace().chunks);
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadLocalWorkspace().memory);
  const [findings, setFindings] = useState<FindingCard[]>(() => loadLocalWorkspace().findings);
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadLocalWorkspace().sessions);
  const [logs, setLogs] = useState<RetrievalLogEntry[]>(() => loadLocalWorkspace().logs);
  const [agents, setAgents] = useState<AgentStreamState[]>(initialSeed.agents);

  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const initial = loadLocalWorkspace().sessions;
    return initial[0]?.id ?? '';
  });
  const [scopeDocId, setScopeDocId] = useState<string | null>(null);
  const [streamingEnabled, setStreamingEnabled] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexingMessage, setIndexingMessage] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Inspector selection
  const [inspectorDocId, setInspectorDocId] = useState<string | null>(null);
  const [highlightedChunkId, setHighlightedChunkId] = useState<string | null>(null);

  const updateAgent = (id: AgentId, patch: Partial<AgentStreamState>) => {
    setAgents((prev) =>
      prev.map((a) =>
        a.id === id ? { ...a, ...patch, lastUpdated: new Date().toISOString() } : a,
      ),
    );
  };

  useEffect(() => {
    try {
      const payload: LocalWorkspaceState = {
        documents,
        chunks,
        memory: memories,
        findings,
        sessions,
        logs,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [documents, chunks, memories, findings, sessions, logs]);

  // Ensure an active session always exists
  const activeSession = useMemo<ChatSession>(() => {
    const existing = sessions.find((s) => s.id === activeSessionId);
    if (existing) return existing;
    const fallback: ChatSession = {
      id: safeId('sess'),
      title: 'New research session',
      scopeDocId,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return fallback;
  }, [sessions, activeSessionId, scopeDocId]);

  const handleNewSession = () => {
    const fresh: ChatSession = {
      id: safeId('sess'),
      title: 'New research session',
      scopeDocId,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (id === activeSessionId) {
        setActiveSessionId(next[0]?.id ?? '');
      }
      return next;
    });
  };

  const handleClearAllSessions = () => {
    setSessions([]);
    setActiveSessionId('');
  };

  const handleAddMemory = (label: string, content: string, sourceTitle = 'Manual note') => {
    const item: MemoryItem = {
      id: safeId('mem'),
      label,
      content,
      sourceTitle,
      active: true,
      createdAt: new Date().toISOString(),
    };
    setMemories((prev) => [item, ...prev]);
  };

  const handleToggleMemory = (id: string) => {
    let nextActive = false;
    setMemories((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        nextActive = !m.active;
        return { ...m, active: nextActive };
      }),
    );
  };

  const handleDeleteMemory = (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const indexPlainTextDocument = async (
    title: string,
    fileName: string,
    format: ResearchDocument['format'],
    sizeBytes: number,
    rawText: string,
  ) => {
    const startMs = Date.now();
    const docId = safeId('doc');
    const createdAt = new Date().toISOString();

    updateAgent('parser', {
      status: 'active',
      progress: 35,
      currentTask: `Splitting "${fileName}" into overlapping chunks`,
      itemsProcessed: 0,
      totalItems: 1,
    });
    setIndexingMessage(`Parsing and chunking ${fileName}...`);

    const drafts = chunkText(rawText, { chunkSize: 640, overlap: 100 });
    if (drafts.length === 0) {
      throw new Error(`No indexable text found in "${fileName}".`);
    }

    updateAgent('parser', {
      status: 'complete',
      progress: 100,
      currentTask: `Split "${fileName}" into ${drafts.length} chunks`,
      itemsProcessed: drafts.length,
      totalItems: drafts.length,
      elapsedMs: Date.now() - startMs,
    });

    const embedStart = Date.now();
    updateAgent('embedder', {
      status: 'active',
      progress: 28,
      currentTask: `Embedding ${drafts.length} chunks via gemini-embedding-2`,
      itemsProcessed: 0,
      totalItems: drafts.length,
    });
    setIndexingMessage(`Generating vector embeddings for ${drafts.length} chunks...`);

    const textsToEmbed = drafts.map((d) => d.content);
    const embedRes = await fetch('/api/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts: textsToEmbed.slice(0, 48) }),
    });
    const embedBody = (await embedRes.json()) as {
      error?: string;
      dimensions?: number;
      vectors?: number[][];
    };

    if (!embedRes.ok || !Array.isArray(embedBody.vectors)) {
      throw new Error(embedBody.error || 'Vector embedding failed.');
    }

    const vectorDims = embedBody.dimensions ?? (embedBody.vectors[0]?.length || 64);
    const newChunks: DocumentChunk[] = drafts.slice(0, 48).map((draft, idx) => ({
      id: `${docId}_c${draft.chunkIndex}`,
      docId,
      docTitle: title,
      fileName,
      chunkIndex: draft.chunkIndex,
      content: draft.content,
      charStart: draft.charStart,
      charEnd: draft.charEnd,
      tokenCount: draft.tokenCount,
      embedding: embedBody.vectors![idx] ?? [],
      vectorMode: 'gemini',
      keywords: draft.keywords,
      createdAt,
    }));

    const newDoc: ResearchDocument = {
      id: docId,
      title,
      fileName,
      format,
      sizeBytes,
      chunkCount: newChunks.length,
      tokenCount: estimateTokens(rawText),
      vectorDims,
      status: 'ready',
      summary: rawText.replace(/\s+/g, ' ').trim().slice(0, 220),
      sourceLabel: `Uploaded - ${format.toUpperCase()}`,
      createdAt,
    };

    updateAgent('embedder', {
      status: 'complete',
      progress: 100,
      currentTask: `Stored ${newChunks.length} vectors (${vectorDims}-dim)`,
      itemsProcessed: newChunks.length,
      totalItems: newChunks.length,
      elapsedMs: Date.now() - embedStart,
    });

    setDocuments((prev) => [newDoc, ...prev]);
    setChunks((prev) => [...newChunks, ...prev]);
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setUploadError(null);
    setIsIndexing(true);

    try {
      for (const file of files) {
        const validation = validateUploadFile(file.name, file.size);
        if (!validation.ok) {
          throw new Error(validation.error);
        }

        let extractedText = '';
        if (validation.format === 'pdf') {
          updateAgent('parser', {
            status: 'active',
            progress: 15,
            currentTask: `Extracting text from PDF "${file.name}"`,
            itemsProcessed: 0,
            totalItems: 1,
          });
          setIndexingMessage(`Extracting structured Markdown from ${file.name}...`);
          const base64Data = await fileToBase64(file);
          const parseRes = await fetch('/api/parse-document', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fileName: file.name,
              mimeType: 'application/pdf',
              base64Data,
            }),
          });
          const parseBody = (await parseRes.json()) as { text?: string; error?: string };
          if (!parseRes.ok || !parseBody.text) {
            throw new Error(parseBody.error || `Could not extract text from ${file.name}.`);
          }
          extractedText = parseBody.text;
        } else {
          extractedText = await file.text();
        }

        await indexPlainTextDocument(
          buildTitleFromFile(file.name),
          file.name,
          validation.format,
          file.size,
          extractedText,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document indexing failed.';
      setUploadError(msg);
      updateAgent('parser', { status: 'error', currentTask: msg.slice(0, 80) });
      updateAgent('embedder', { status: 'error', currentTask: 'Indexing interrupted' });
    } finally {
      setIsIndexing(false);
      setIndexingMessage('');
    }
  };

  const handleCreateTextNote = async (title: string, content: string, format: 'md' | 'txt') => {
    setUploadError(null);
    setIsIndexing(true);
    try {
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'source';
      const fileName = `${slug}.${format}`;
      const sizeBytes = new TextEncoder().encode(content).length;
      await indexPlainTextDocument(title, fileName, format, sizeBytes, content);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Indexing failed.';
      setUploadError(msg);
      updateAgent('embedder', { status: 'error', currentTask: msg.slice(0, 80) });
    } finally {
      setIsIndexing(false);
      setIndexingMessage('');
    }
  };

  const handleDeleteDoc = (docId: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    setChunks((prev) => prev.filter((c) => c.docId !== docId));
    if (scopeDocId === docId) setScopeDocId(null);
    if (inspectorDocId === docId) setInspectorDocId(null);
  };

  const handleSendQuery = async (promptText: string) => {
    if (isGenerating) return;
    setIsGenerating(true);

    const queryStarted = Date.now();
    const scopedDoc = scopeDocId ? documents.find((d) => d.id === scopeDocId) : null;
    const scopeLabel = scopedDoc ? scopedDoc.fileName : 'Global (All documents)';
    const mode: 'sse' | 'batch' = streamingEnabled ? 'sse' : 'batch';

    const userMsg: ChatMessage = {
      id: safeId('msg'),
      role: 'user',
      content: promptText,
      timestamp: new Date().toISOString(),
      scopeDocId,
      scopeLabel,
      mode,
      citations: [],
    };

    const assistantMsgId = safeId('msg');
    const pendingAssistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      scopeDocId,
      scopeLabel,
      streaming: mode === 'sse',
      mode,
      citations: [],
    };

    const targetSessionId = activeSession.id;
    const sessionTitle =
      activeSession.messages.length === 0
        ? promptText.slice(0, 56) + (promptText.length > 56 ? '...' : '')
        : activeSession.title;

    const baseMessages = [...activeSession.messages, userMsg, pendingAssistantMsg];
    const upsertSession = (messages: ChatMessage[]): ChatSession => ({
      id: targetSessionId,
      title: sessionTitle,
      scopeDocId,
      messages,
      createdAt: activeSession.createdAt,
      updatedAt: new Date().toISOString(),
    });

    setActiveSessionId(targetSessionId);
    setSessions((prev) => {
      const updated = upsertSession(baseMessages);
      const exists = prev.some((s) => s.id === targetSessionId);
      return exists ? prev.map((s) => (s.id === targetSessionId ? updated : s)) : [updated, ...prev];
    });

    const poolCount = scopeDocId ? chunks.filter((c) => c.docId === scopeDocId).length : chunks.length;
    const stages: RetrievalLogEntry['agentStages'] = [];

    try {
      let queryVector: number[] | null = null;
      const hasGeminiChunks = chunks.some((c) => c.vectorMode === 'gemini');
      if (hasGeminiChunks) {
        const embedStart = Date.now();
        updateAgent('embedder', {
          status: 'active',
          progress: 45,
          currentTask: 'Embedding research query',
          itemsProcessed: 0,
          totalItems: 1,
        });
        const embedRes = await fetch('/api/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: [promptText] }),
        });
        if (embedRes.ok) {
          const data = (await embedRes.json()) as { vectors?: number[][] };
          queryVector = data.vectors?.[0] ?? null;
        }
        const embedMs = Date.now() - embedStart;
        stages.push({
          agent: 'Vector Embedder Agent',
          detail: queryVector ? 'Generated 64-dim query vector via gemini-embedding-2' : 'Fell back to lexical scoring',
          durationMs: embedMs,
        });
        updateAgent('embedder', {
          status: 'complete',
          progress: 100,
          currentTask: 'Query vector ready',
          itemsProcessed: 1,
          totalItems: 1,
          elapsedMs: embedMs,
        });
      }

      const retrieveStart = Date.now();
      updateAgent('retriever', {
        status: 'active',
        progress: 60,
        currentTask: `Scanning ${poolCount} chunks in ${scopeLabel}`,
        itemsProcessed: 0,
        totalItems: Math.max(1, poolCount),
      });

      const retrieved = rankChunks(chunks, queryVector, promptText, scopeDocId, 5);
      const retrieveMs = Date.now() - retrieveStart;
      stages.push({
        agent: 'Retriever Agent',
        detail: `Ranked top ${retrieved.length} of ${poolCount} chunks (${scopeLabel})`,
        durationMs: retrieveMs,
      });

      updateAgent('retriever', {
        status: 'complete',
        progress: 100,
        currentTask: `Matched ${retrieved.length} of ${poolCount} chunks`,
        itemsProcessed: retrieved.length,
        totalItems: Math.max(1, poolCount),
        elapsedMs: retrieveMs,
      });

      const chunkMap = new Map(chunks.map((c) => [c.id, c]));
      const contextPayload = retrieved.map((r) => ({
        docTitle: r.docTitle,
        fileName: r.fileName,
        chunkIndex: r.chunkIndex,
        score: r.score,
        content: chunkMap.get(r.chunkId)?.content ?? r.excerpt,
      }));

      const activeMemories = memories
        .filter((m) => m.active)
        .map((m) => ({ label: m.label, content: m.content }));

      const historyPayload = activeSession.messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const applyAssistantUpdate = (patch: Partial<ChatMessage>) => {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== targetSessionId) return s;
            return {
              ...s,
              updatedAt: new Date().toISOString(),
              messages: s.messages.map((m) => (m.id === assistantMsgId ? { ...m, ...patch } : m)),
            };
          }),
        );
      };

      applyAssistantUpdate({ citations: retrieved });

      const synthStart = Date.now();
      updateAgent('synthesizer', {
        status: 'active',
        progress: 18,
        currentTask: mode === 'sse' ? 'Opening live SSE synthesis stream' : 'Generating complete batch response',
        itemsProcessed: 0,
        totalItems: 1,
      });

      let fullText = '';

      if (mode === 'sse') {
        const res = await fetch('/api/research/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: promptText,
            scopeLabel,
            chunks: contextPayload,
            memories: activeMemories,
            history: historyPayload,
          }),
        });

        if (!res.ok || !res.body) {
          const errText = await res.text();
          throw new Error(errText || 'SSE research stream failed.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            const eventLine = block.split('\n').find((l) => l.startsWith('event:'));
            const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
            if (!eventLine || !dataLine) continue;
            const eventName = eventLine.replace('event:', '').trim();
            const rawJson = dataLine.replace('data:', '').trim();
            try {
              const payload = JSON.parse(rawJson) as {
                text?: string;
                progress?: number;
                task?: string;
                message?: string;
              };
              if (eventName === 'stage' && payload.task) {
                updateAgent('synthesizer', {
                  status: 'active',
                  progress: payload.progress ?? 25,
                  currentTask: payload.task,
                });
              } else if (eventName === 'delta' && payload.text) {
                fullText += payload.text;
                applyAssistantUpdate({ content: fullText, streaming: true });
                updateAgent('synthesizer', {
                  status: 'active',
                  progress: payload.progress ?? 60,
                  currentTask: `Streaming answer (${fullText.length} chars)`,
                });
              } else if (eventName === 'error') {
                throw new Error(payload.message || 'Upstream streaming error.');
              }
            } catch (parseErr) {
              if (eventName === 'error') throw parseErr;
            }
          }
        }
      } else {
        const res = await fetch('/api/research/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: promptText,
            scopeLabel,
            chunks: contextPayload,
            memories: activeMemories,
            history: historyPayload,
          }),
        });
        const body = (await res.json()) as { text?: string; error?: string };
        if (!res.ok) {
          throw new Error(body.error || 'Batch research query failed.');
        }
        fullText = body.text ?? '';
      }

      const synthMs = Date.now() - synthStart;
      const totalMs = Date.now() - queryStarted;
      stages.push({
        agent: 'Synthesizer Agent',
        detail: mode === 'sse' ? 'Streamed grounded synthesis via SSE' : 'Delivered full batch synthesis',
        durationMs: synthMs,
      });

      applyAssistantUpdate({
        content: fullText || 'No synthesis text was returned.',
        streaming: false,
        citations: retrieved,
      });

      updateAgent('synthesizer', {
        status: 'complete',
        progress: 100,
        currentTask: `Completed ${mode === 'sse' ? 'SSE' : 'batch'} synthesis`,
        itemsProcessed: 1,
        totalItems: 1,
        elapsedMs: synthMs,
      });

      const logEntry: RetrievalLogEntry = {
        id: safeId('log'),
        query: promptText,
        scopeLabel,
        scopeDocId,
        mode,
        totalChunksScanned: poolCount,
        retrieved,
        agentStages: stages,
        latencyMs: totalMs,
        timestamp: new Date().toISOString(),
      };
      setLogs((prev) => [logEntry, ...prev]);

      const newFinding: FindingCard = {
        id: safeId('find'),
        title: promptText.slice(0, 88) + (promptText.length > 88 ? '...' : ''),
        summary: fullText.replace(/[#*`>_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 210),
        sourceDocs: Array.from(new Set(retrieved.map((r) => r.fileName))).slice(0, 4),
        chunkCount: retrieved.length,
        agentName: 'Synthesizer Agent',
        timestamp: new Date().toISOString(),
        queryPrompt: promptText.slice(0, 500),
      };
      setFindings((prev) => [newFinding, ...prev].slice(0, 12));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Research request failed.';
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== targetSessionId) return s;
          return {
            ...s,
            messages: s.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, streaming: false, error: msg } : m,
            ),
          };
        }),
      );
      updateAgent('synthesizer', {
        status: 'error',
        progress: 100,
        currentTask: msg.slice(0, 80),
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleInspectChunk = (docId: string, chunkId: string) => {
    setInspectorDocId(docId);
    setHighlightedChunkId(chunkId);
    setActiveView('inspector');
  };

  const handleRunFindingPrompt = (prompt: string) => {
    setActiveView('chat');
    void handleSendQuery(prompt);
  };

  const viewTitle: Record<ViewId, string> = {
    dashboard: 'Dashboard',
    knowledge: 'Knowledge Base',
    chat: 'Research Chat',
    inspector: 'Chunk Inspector',
    logs: 'Retrieval Logs',
  };

  return (
    <div className="min-h-screen bg-canvas cobalt-grid-surface text-[#F0F6FC] flex">
      {showIntro && <IntroOverlay onComplete={() => setShowIntro(false)} />}

      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        documentCount={documents.length}
        chunkCount={chunks.length}
        logCount={logs.length}
        sessions={sessions}
        activeSessionId={activeSession.id}
        onSelectSession={setActiveSessionId}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        onClearAllSessions={handleClearAllSessions}
        memories={memories}
        onAddMemory={(label, content) => handleAddMemory(label, content)}
        onToggleMemory={handleToggleMemory}
        onDeleteMemory={handleDeleteMemory}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        isIntroDocking={showIntro}
        theme={theme}
        onChangeTheme={setTheme}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-line bg-canvas/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-line p-2 text-[#CBD5E1] hover:border-accent/50 hover:text-accent lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="lg:hidden">
              <BrandLogo size="sm" />
            </div>
            <div className="hidden lg:flex items-center gap-2 text-sm">
              <span className="text-[#64748B]">Workspace</span>
              <span className="text-[#334155]" aria-hidden="true">/</span>
              <span className="font-medium text-[#F0F6FC]">{viewTitle[activeView]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block">
              <ThemeSwitcher theme={theme} onChange={setTheme} />
            </div>
            <button
              type="button"
              onClick={() => setActiveView('knowledge')}
              className="rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover whitespace-nowrap"
            >
              Upload files
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeView === 'dashboard' && (
            <DashboardView
              agents={agents}
              findings={findings}
              documents={documents}
              totalChunks={chunks.length}
              logs={logs}
              onNavigate={setActiveView}
              onRunFindingPrompt={handleRunFindingPrompt}
              onOpenUpload={() => setActiveView('knowledge')}
            />
          )}

          {activeView === 'knowledge' && (
            <KnowledgeBaseView
              documents={documents}
              isIndexing={isIndexing}
              indexingMessage={indexingMessage}
              uploadError={uploadError}
              onDismissError={() => setUploadError(null)}
              onUploadFiles={(files) => void handleUploadFiles(files)}
              onCreateTextNote={(title, content, format) =>
                void handleCreateTextNote(title, content, format)
              }
              onInspectDoc={(docId) => {
                setInspectorDocId(docId);
                setHighlightedChunkId(null);
                setActiveView('inspector');
              }}
              onQueryDoc={(docId) => {
                setScopeDocId(docId);
                setActiveView('chat');
              }}
              onDeleteDoc={handleDeleteDoc}
            />
          )}

          {activeView === 'chat' && (
            <ResearchChatView
              session={activeSession}
              documents={documents}
              agents={agents}
              scopeDocId={scopeDocId}
              onChangeScope={setScopeDocId}
              streamingEnabled={streamingEnabled}
              onToggleStreaming={setStreamingEnabled}
              isGenerating={isGenerating}
              activeMemoryCount={memories.filter((m) => m.active).length}
              onSendMessage={(prompt) => void handleSendQuery(prompt)}
              onClearSession={() => {
                setSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSession.id
                      ? { ...s, messages: [], updatedAt: new Date().toISOString() }
                      : s,
                  ),
                );
              }}
              onSaveToMemory={handleAddMemory}
              onInspectChunk={handleInspectChunk}
            />
          )}

          {activeView === 'inspector' && (
            <ChunkInspectorView
              documents={documents}
              chunks={chunks}
              selectedDocId={inspectorDocId}
              highlightedChunkId={highlightedChunkId}
              onSelectDoc={(docId) => {
                setInspectorDocId(docId);
                setHighlightedChunkId(null);
              }}
            />
          )}

          {activeView === 'logs' && (
            <RetrievalLogsView
              logs={logs}
              onInspectChunk={handleInspectChunk}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceErrorBoundary>
      <DeepWeaverWorkspace />
    </WorkspaceErrorBoundary>
  );
}
