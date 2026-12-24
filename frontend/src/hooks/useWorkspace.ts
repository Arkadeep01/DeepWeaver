import { useEffect, useRef, useState } from 'react';
import { ApiError, DeepWeaverApi } from '../lib/apiClient';
import type { Conversation, ExportFormat, MemoryUpdate, Message, ResearchRun, Thread, TurnRequest } from '../types/backend';

type Pending = { conversationId: string; body: TurnRequest; stream: boolean };
const SELECTED_KEY = 'cobalt_index_selected_v1';
const messageOf = (e: unknown) => e instanceof Error ? e.message : 'Unexpected request failure.';
export const isThreadRunning = (thread: Thread | null) =>
  !!thread?.messages.some(m => m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming'));

export function useWorkspace(api: DeepWeaverApi, onUnauthorized: () => void) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [thread, setThread] = useState<Thread | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [health, setHealth] = useState<{ api: string; db: string }>({ api: 'Checking', db: 'Checking' });
  const [preview, setPreview] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const controller = useRef<AbortController | null>(null);
  const background = useRef(new AbortController());
  const selected = useRef<string | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);
  const archiveRef = useRef<Conversation[]>([]);
  const convCache = useRef(new Map<string, Conversation>());
  const threadCache = useRef(new Map<string, Thread>());
  const version = useRef(0);

  const remember = (value: Pending | null) => { pendingRef.current = value; setPending(value); };
  const setSelected = (id: string | null) => { selected.current = id; try { if (id) sessionStorage.setItem(SELECTED_KEY, id); else sessionStorage.removeItem(SELECTED_KEY); } catch {} };
  const cacheConversations = (list: Conversation[]) => { for (const c of list) convCache.current.set(c.id, c); };
  const cacheThread = (t: Thread) => { threadCache.current.set(t.conversation.id, t); };
  const mergeConversations = (active: Conversation[], archived: Conversation[]) =>
    [...new Map([...active, ...archived].map(c => [c.id, c])).values()]
      .sort((a,b) => b.updated_at.localeCompare(a.updated_at));
  const setConversationsSafe = (all: Conversation[]) => { conversationsRef.current = all; setConversations(all); };

  function handleBackgroundError(e: unknown, signal: AbortSignal, v: number) {
    if (signal.aborted || version.current !== v) return;
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) onUnauthorized();
  }

  async function loadHealth(signal: AbortSignal, v: number) {
    try {
      const [a, db] = await Promise.all([api.health(signal), api.databaseHealth(signal)]);
      if (!signal.aborted && version.current === v) setHealth({ api: a.status, db: db.status + ' · ' + db.database });
    } catch (e) {
      if (signal.aborted || version.current !== v) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { onUnauthorized(); return; }
      setHealth({ api: 'Unavailable / unverified', db: 'Unavailable / unverified' });
    }
  }

  function applyRuns(id: string, batch: ResearchRun[], v: number) {
    if (version.current !== v) return;
    setThread(prev => {
      if (!prev || prev.conversation.id !== id) return prev;
      const byMessage = new Map(prev.runs.map(r => [r.id, r]));
      let changed = false;
      for (const r of batch) if (byMessage.get(r.id) !== r) { byMessage.set(r.id, r); changed = true; }
      if (!changed) return prev;
      const next = { ...prev, runs: [...byMessage.values()] };
      cacheThread(next);
      return next;
    });
  }

  async function loadRuns(id: string, messages: Message[], signal: AbortSignal, v: number) {
    try {
      await api.threadRuns(id, messages, signal, batch => applyRuns(id, batch, v));
    } catch (e) { handleBackgroundError(e, signal, v); }
  }

  async function loadThread(id: string, signal: AbortSignal, v: number, preloaded?: Message[] | null): Promise<Thread> {
    const cached = convCache.current.get(id) ?? conversationsRef.current.find(c => c.id === id) ?? null;
    const core = cached
      ? { conversation: cached, messages: preloaded ?? (await api.messages(id, signal)).sort((a,b) => a.sequence-b.sequence) }
      : preloaded
        ? { conversation: (await api.get(id, signal)), messages: preloaded }
        : await api.threadCore(id, signal);
    if (signal.aborted || version.current !== v) return { ...core, runs: [] };
    cacheConversations([core.conversation]);
    const next: Thread = { ...core, runs: threadCache.current.get(id)?.runs ?? [] };
    setThread(next);
    cacheThread(next);
    const p = pendingRef.current;
    if (p?.conversationId === id && core.messages.some(m => m.request_id === p.body.request_id &&
      m.role === 'assistant' && ['completed','failed','interrupted'].includes(m.status))) remember(null);
    return next;
  }

  async function loadList(signal: AbortSignal, v: number) {
    const [active, archived] = await Promise.all([api.list(false, signal), api.list(true, signal)]);
    const all = mergeConversations(active, archived);
    if (!signal.aborted && version.current === v) {
      archiveRef.current = archived;
      cacheConversations(all);
      setConversationsSafe(all);
    }
    return all;
  }

  async function execute(fn: (signal: AbortSignal, v: number) => Promise<void>): Promise<string | null> {
    if (controller.current) return 'Another request is in progress.';
    const ctrl = new AbortController();
    controller.current = ctrl; setBusy(true); setError('');
    const v = ++version.current;
    try { await fn(ctrl.signal, v); return null; }
    catch (e) {
      if (ctrl.signal.aborted || version.current !== v) return null;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { onUnauthorized(); return null; }
      const msg = messageOf(e);
      setError(msg);
      return msg;
    } finally {
      if (controller.current === ctrl) {
        controller.current = null;
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }
  }

  async function refreshState(signal: AbortSignal, v: number) {
    const bg = background.current.signal;
    void loadHealth(bg, v);
    let preferred = selected.current;
    if (!preferred) { try { preferred = sessionStorage.getItem(SELECTED_KEY); } catch {} }
    const preloaded = preferred
      ? api.messages(preferred, bg).then(m => m.sort((a,b) => a.sequence-b.sequence)).catch(() => null)
      : Promise.resolve(null);
    const activePromise = api.list(false, signal).then(active => {
      if (!signal.aborted && version.current === v) {
        cacheConversations(active);
        setConversationsSafe(mergeConversations(active, archiveRef.current));
      }
      return active;
    });
    void api.list(true, bg).then(archived => {
      if (bg.aborted || version.current !== v) return;
      archiveRef.current = archived;
      cacheConversations(archived);
      setConversationsSafe(mergeConversations(conversationsRef.current.filter(c => !c.is_archived), archived));
    }).catch(e => handleBackgroundError(e, bg, v));
    const active = await activePromise;
    const merged = mergeConversations(active, archiveRef.current);
    const id = selected.current && merged.some(c => c.id === selected.current)
      ? selected.current : merged.find(c => !c.is_archived)?.id || merged[0]?.id || null;
    setSelected(id);
    if (!id) { if (!signal.aborted && version.current === v) setThread(null); return; }
    const pre = preferred === id ? await preloaded : null;
    const next = await loadThread(id, signal, v, pre?.length ? pre : null);
    if (!signal.aborted && version.current === v) void loadRuns(id, next.messages, bg, v);
  }

  useEffect(() => {
    void execute(refreshState);
    return () => {
      controller.current?.abort(); controller.current = null;
      background.current.abort(); background.current = new AbortController();
    };
  }, [api]);

  function refresh() { return execute(refreshState); }
  function select(id: string) {
    return execute(async (signal, v) => {
      if (pendingRef.current && pendingRef.current.conversationId !== id)
        throw new Error('Resolve the outstanding request in the current conversation first.');
      setSelected(id);
      setThread(threadCache.current.get(id) ?? null); setPreview('');
      const next = await loadThread(id, signal, v);
      if (version.current === v) void loadRuns(id, next.messages, background.current.signal, v);
    });
  }
  function create(title: string) {
    return execute(async (signal, v) => {
      if (pendingRef.current) throw new Error('Resolve the outstanding request first.');
      const c = await api.create(title, signal);
      setSelected(c.id);
      cacheConversations([c]);
      const empty: Thread = { conversation: c, messages: [], runs: [] };
      if (version.current === v) { threadCache.current.set(c.id, empty); setThread(empty); }
      await Promise.all([loadList(signal, v), loadThread(c.id, signal, v)]);
    });
  }
  function change(id: string, patch: Partial<Pick<Conversation, 'title' | 'is_archived'>>) {
    return execute(async (signal, v) => {
      const updated = await api.update(id, patch, signal);
      cacheConversations([updated]);
      const cached = threadCache.current.get(id);
      if (cached && version.current === v) { const next = { ...cached, conversation: updated }; cacheThread(next); setThread(next); }
      await Promise.all([loadList(signal, v), selected.current === id ? loadThread(id, signal, v) : Promise.resolve()]);
    });
  }
  function memory(id: string, patch: MemoryUpdate) {
    return execute(async (signal, v) => {
      const updated = await api.memory(id, patch, signal);
      cacheConversations([updated]);
      const cached = threadCache.current.get(id);
      if (cached && version.current === v) { const next = { ...cached, conversation: updated }; cacheThread(next); setThread(next); }
      await Promise.all([loadList(signal, v), loadThread(id, signal, v)]);
    });
  }
  function clear(id: string) {
    return execute(async (signal, v) => {
      await api.clear(id, signal);
      const cached = threadCache.current.get(id);
      if (cached && version.current === v) { const next = { ...cached, messages: [], runs: [] }; cacheThread(next); setThread(next); }
      await Promise.all([loadList(signal, v), loadThread(id, signal, v)]);
    });
  }
  function remove(id: string) {
    return execute(async (signal, v) => {
      await api.remove(id, signal);
      convCache.current.delete(id); threadCache.current.delete(id);
      if (selected.current === id) { setSelected(null); setThread(null); }
      await refreshState(signal, v);
    });
  }
  function perform(p: Pending) {
    return execute(async (signal, v) => {
      remember(p); setPreview('');
      try {
        const result = p.stream
          ? await api.stream(p.conversationId, p.body, delta => { if (!signal.aborted) setPreview(s => s + delta); }, signal)
          : await api.submit(p.conversationId, p.body, signal);
        if (result.user_message.conversation_id !== p.conversationId ||
            result.assistant_message.conversation_id !== p.conversationId ||
            result.assistant_message.request_id !== p.body.request_id)
          throw new Error('Unexpected turn identity. Refresh persisted history.');
        const [next] = await Promise.all([loadThread(p.conversationId, signal, v), loadList(signal, v)]);
        await loadRuns(p.conversationId, next.messages, signal, v);
        if (!['completed','failed','interrupted'].includes(result.assistant_message.status)) {
          setError('Turn is still running on the server. Refresh to check progress.');
        }
      } catch (e) {
        if (!signal.aborted && !(e instanceof ApiError && [401,403].includes(e.status))) {
          try { await Promise.all([loadThread(p.conversationId, signal, v), loadList(signal, v)]); } catch {}
          // Validation / ownership / unsupported feature rejects are not uncertain writes.
          if (e instanceof ApiError && [404,422,501].includes(e.status)) remember(null);
        }
        throw e;
      } finally { if (!signal.aborted) setPreview(''); }
    });
  }
  function send(id: string, content: string, reportId: string | null, stream: boolean) {
    if (controller.current || pendingRef.current || isThreadRunning(thread) || thread?.conversation.id !== id) return Promise.resolve();
    if (reportId && !thread.runs.some(r => r.id === reportId && r.status === 'completed' && r.report)) {
      setError('Select a completed report from this conversation.'); return Promise.resolve();
    }
    const request_id = crypto.randomUUID();
    const body: TurnRequest = reportId
      ? { content, request_id, mode: 'qa', research_run_id: reportId }
      : { content, request_id, mode: 'research', research_run_id: null };
    return perform({ conversationId: id, body, stream: !!reportId && stream });
  }
  function retryPending() {
    if (pendingRef.current) return perform(pendingRef.current);
    return Promise.resolve();
  }
  function download(id: string, format: ExportFormat, raw: boolean) {
    return execute(async signal => {
      const { blob, filename } = await api.export(id, format, raw, signal);
      const url = URL.createObjectURL(blob); const a = document.createElement('a');
      a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  return { conversations, thread, busy, error, health, preview, pending, running: isThreadRunning(thread),
    refresh, select, create, change, memory, clear, remove, send, retryPending, download };
}
