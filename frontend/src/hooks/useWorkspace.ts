import { useEffect, useRef, useState } from 'react';
import { ApiError, DeepWeaverApi } from '../lib/apiClient';
import type { Conversation, ExportFormat, MemoryUpdate, Thread, TurnRequest } from '../types/backend';

type Pending = { conversationId: string; body: TurnRequest; stream: boolean };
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
  const selected = useRef<string | null>(null);
  const pendingRef = useRef<Pending | null>(null);

  const remember = (value: Pending | null) => { pendingRef.current = value; setPending(value); };
  async function loadList(signal: AbortSignal) {
    const [active, archived] = await Promise.all([api.list(false, signal), api.list(true, signal)]);
    const all = [...new Map([...active, ...archived].map(c => [c.id, c])).values()]
      .sort((a,b) => b.updated_at.localeCompare(a.updated_at));
    if (!signal.aborted) setConversations(all);
    return all;
  }
  async function loadThread(id: string, signal: AbortSignal) {
    const next = await api.thread(id, signal);
    if (signal.aborted) return next;
    setThread(next);
    const p = pendingRef.current;
    if (p?.conversationId === id && next.messages.some(m => m.request_id === p.body.request_id &&
      m.role === 'assistant' && ['completed','failed','interrupted'].includes(m.status))) remember(null);
    return next;
  }

  async function execute(fn: (signal: AbortSignal) => Promise<void>) {
    if (controller.current) return;
    const ctrl = new AbortController();
    controller.current = ctrl; setBusy(true); setError('');
    try { await fn(ctrl.signal); }
    catch (e) {
      if (ctrl.signal.aborted) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { onUnauthorized(); return; }
      setError(messageOf(e));
    } finally {
      if (controller.current === ctrl) {
        controller.current = null;
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }
  }

  async function refreshState(signal: AbortSignal) {
    try {
      const a = await api.health(signal);
      const db = await api.databaseHealth(signal);
      if (!signal.aborted) setHealth({ api: a.status, db: db.status + ' · ' + db.database });
    } catch(e) {
      if (!signal.aborted) setHealth({ api: 'Unavailable / unverified', db: 'Unavailable / unverified' });
      throw e;
    }
    const all = await loadList(signal);
    const id = selected.current && all.some(c => c.id === selected.current)
      ? selected.current : all.find(c => !c.is_archived)?.id || all[0]?.id || null;
    selected.current = id;
    if (!id) { setThread(null); return; }
    await loadThread(id, signal);
  }

  useEffect(() => {
    void execute(refreshState);
    return () => { controller.current?.abort(); controller.current = null; };
  }, [api]);

  function refresh() { return execute(refreshState); }
  function select(id: string) {
    return execute(async signal => {
      if (pendingRef.current && pendingRef.current.conversationId !== id)
        throw new Error('Resolve the outstanding request in the current conversation first.');
      selected.current = id; setThread(null); setPreview('');
      await loadThread(id, signal);
    });
  }
  function create(title: string) {
    return execute(async signal => {
      if (pendingRef.current) throw new Error('Resolve the outstanding request first.');
      const c = await api.create(title, signal);
      selected.current = c.id; setThread(null); await loadList(signal); await loadThread(c.id, signal);
    });
  }
  function change(id: string, patch: Partial<Pick<Conversation, 'title' | 'is_archived'>>) {
    return execute(async signal => { await api.update(id, patch, signal); await loadList(signal); if (selected.current === id) await loadThread(id, signal); });
  }
  function memory(id: string, patch: MemoryUpdate) {
    return execute(async signal => { await api.memory(id, patch, signal); await loadList(signal); await loadThread(id, signal); });
  }
  function clear(id: string) {
    return execute(async signal => { await api.clear(id, signal); await loadList(signal); await loadThread(id, signal); });
  }
  function remove(id: string) {
    return execute(async signal => {
      await api.remove(id, signal); if (selected.current === id) { selected.current = null; setThread(null); }
      await refreshState(signal);
    });
  }
  function perform(p: Pending) {
    return execute(async signal => {
      remember(p); setPreview('');
      try {
        const result = p.stream
          ? await api.stream(p.conversationId, p.body, delta => { if (!signal.aborted) setPreview(s => s + delta); }, signal)
          : await api.submit(p.conversationId, p.body, signal);
        if (result.user_message.conversation_id !== p.conversationId ||
            result.assistant_message.conversation_id !== p.conversationId ||
            result.assistant_message.request_id !== p.body.request_id)
          throw new Error('Unexpected turn identity. Refresh persisted history.');
        await loadThread(p.conversationId, signal);
        await loadList(signal);
        if (!['completed','failed','interrupted'].includes(result.assistant_message.status)) {
          setError('Turn is still running on the server. Refresh to check progress.');
        }
      } catch (e) {
        if (!signal.aborted && !(e instanceof ApiError && [401,403].includes(e.status))) {
          try { await loadThread(p.conversationId, signal); await loadList(signal); } catch {}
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
