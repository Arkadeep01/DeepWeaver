import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  BookmarkPlus,
  ChevronDown,
  Download,
  Loader2,
  Send,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AgentStreamState,
  ChatSession,
  ResearchDocument,
} from '../types/research';
import { PROMPT_TEMPLATES } from '../data/seedData';
import { formatChatAsMarkdown } from '../utils/rag';

interface ResearchChatViewProps {
  session: ChatSession;
  documents: ResearchDocument[];
  agents: AgentStreamState[];
  scopeDocId: string | null;
  onChangeScope: (docId: string | null) => void;
  streamingEnabled: boolean;
  onToggleStreaming: (enabled: boolean) => void;
  isGenerating: boolean;
  activeMemoryCount: number;
  onSendMessage: (prompt: string) => void;
  onClearSession: () => void;
  onSaveToMemory: (label: string, content: string, sourceTitle: string) => void;
  onInspectChunk: (docId: string, chunkId: string) => void;
}

export function ResearchChatView({
  session,
  documents,
  agents,
  scopeDocId,
  onChangeScope,
  streamingEnabled,
  onToggleStreaming,
  isGenerating,
  activeMemoryCount,
  onSendMessage,
  onClearSession,
  onSaveToMemory,
  onInspectChunk,
}: ResearchChatViewProps) {
  const [draft, setDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session.messages.length, session.messages[session.messages.length - 1]?.content]);

  const scopedDoc = scopeDocId ? documents.find((d) => d.id === scopeDocId) : null;
  const scopeLabel = scopedDoc ? scopedDoc.fileName : 'Global (All documents)';

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed || isGenerating) return;
    onSendMessage(trimmed);
    setDraft('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleExportMarkdown = () => {
    const md = formatChatAsMarkdown(session, scopeLabel);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'research-chat';
    link.href = url;
    link.download = `${safeName}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const activeAgents = agents.filter((a) => a.status === 'active');

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col rounded-xl border border-line bg-panel overflow-hidden">
      {/* Toolbar: Scope selector + Streaming toggle + Export / Clear */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-sidebar px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <label htmlFor="chat-scope-select" className="text-xs text-[#94A3B8] whitespace-nowrap">
              Scope
            </label>
            <div className="relative">
              <select
                id="chat-scope-select"
                value={scopeDocId ?? ''}
                onChange={(e) => onChangeScope(e.target.value || null)}
                className="max-w-[240px] appearance-none rounded-lg border border-line-strong bg-input py-1.5 pl-2.5 pr-8 text-xs text-[#F0F6FC] focus:border-accent/60 focus:outline-none"
              >
                <option value="">Global (All {documents.length} docs)</option>
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.fileName}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
            </div>
          </div>

          <div
            className="inline-flex rounded-lg border border-line bg-input p-0.5"
            role="group"
            aria-label="Response delivery mode"
          >
            <button
              type="button"
              onClick={() => onToggleStreaming(true)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                streamingEnabled
                  ? 'bg-primary text-on-primary'
                  : 'text-[#94A3B8] hover:text-[#F0F6FC]'
              }`}
            >
              Stream SSE
            </button>
            <button
              type="button"
              onClick={() => onToggleStreaming(false)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                !streamingEnabled
                  ? 'bg-primary text-on-primary'
                  : 'text-[#94A3B8] hover:text-[#F0F6FC]'
              }`}
            >
              Batch
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportMarkdown}
            disabled={session.messages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-accent/50 hover:text-accent disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .md
          </button>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={session.messages.length === 0}
              aria-label="Clear current chat"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-[#94A3B8] transition-colors hover:border-red-500/40 hover:text-red-400 disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  onClearSession();
                  setConfirmClear(false);
                }}
                className="font-medium text-red-400 hover:text-red-300"
              >
                Confirm clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-[#64748B] hover:text-[#CBD5E1]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Live agent progress banner during synthesis */}
      {isGenerating && activeAgents.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-accent/25 bg-panel-elevated px-5 py-2.5 text-xs">
          {activeAgents.map((agent) => (
            <div key={agent.id} className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
              <span className="font-medium text-[#F0F6FC]">{agent.name}:</span>
              <span className="text-[#94A3B8]">{agent.currentTask}</span>
              <span className="font-mono tabular-nums text-accent">
                {Math.round(agent.progress)}%
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Conversation thread */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 space-y-6">
        {session.messages.length === 0 ? (
          <div className="mx-auto max-w-xl py-10 text-center space-y-3">
            <h2 className="font-display text-xl font-semibold text-[#F0F6FC]">
              Query {scopedDoc ? scopedDoc.title : 'all indexed documents'}
            </h2>
            <p className="text-sm text-[#94A3B8]">
              Use a quick prompt template below or ask a question. Every answer cites retrieved chunks and updates the retrieval log.
            </p>
            <p className="text-xs text-[#64748B]">
              {activeMemoryCount} active memory {activeMemoryCount === 1 ? 'note' : 'notes'} included ·{' '}
              {streamingEnabled ? 'Real-time SSE streaming enabled' : 'Single-shot batch mode enabled'}
            </p>
          </div>
        ) : (
          session.messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-2xl rounded-2xl rounded-tr-sm bg-bubble border border-line-strong px-4 py-3">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#F0F6FC]">
                      {msg.content}
                    </p>
                    <p className="mt-1.5 text-right text-[11px] text-accent-muted/80">
                      {msg.scopeLabel}
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <article key={msg.id} className="max-w-3xl space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span>
                    DeepWeaver Agents · {msg.mode === 'sse' ? 'SSE stream' : 'Batch response'} ·{' '}
                    {msg.citations.length} chunks retrieved
                  </span>
                  {msg.content && !msg.streaming && !msg.error && (
                    <button
                      type="button"
                      onClick={() => {
                        const snippet = msg.content.replace(/[#*`]/g, '').trim().slice(0, 260);
                        onSaveToMemory(
                          `Finding: ${session.title.slice(0, 48)}`,
                          snippet,
                          msg.scopeLabel,
                        );
                        setSavedNoticeId(msg.id);
                        window.setTimeout(() => setSavedNoticeId(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-accent transition-colors"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      {savedNoticeId === msg.id ? 'Saved' : 'Save memory'}
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-line bg-sidebar p-4 sm:p-5">
                  {msg.error ? (
                    <div role="alert" className="flex items-start gap-2.5 text-sm text-red-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                      <span>{msg.error}</span>
                    </div>
                  ) : msg.content ? (
                    <div className="research-prose text-sm">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm text-[#94A3B8]">
                      <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                      Gathering relevant chunks and preparing synthesis...
                    </div>
                  )}
                </div>

                {/* Retrieved Source Citations */}
                {msg.citations.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-[#64748B]">
                      Retrieved sources (click to inspect chunk)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {msg.citations.map((cit) => (
                        <button
                          key={`${msg.id}_${cit.chunkId}`}
                          type="button"
                          onClick={() => onInspectChunk(cit.docId, cit.chunkId)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-line bg-input px-2.5 py-1 font-mono text-[11px] text-[#CBD5E1] transition-colors hover:border-accent/55 hover:text-accent"
                        >
                          <span className="truncate max-w-[260px]">{cit.fileName}</span>
                          <span className="text-[#64748B]">#{cit.chunkIndex + 1}</span>
                          <span className="tabular-nums text-accent-soft">
                            {Math.round(cit.score * 100)}%
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Prompt Templates + Composer */}
      <div className="border-t border-line bg-sidebar p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {PROMPT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={isGenerating}
              onClick={() => onSendMessage(tpl.prompt)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-accent/55 hover:text-accent disabled:opacity-40 whitespace-nowrap"
            >
              <Zap className="h-3 w-3 text-accent-soft" aria-hidden="true" />
              {tpl.label}
            </button>
          ))}
        </div>

        <div className="flex items-end gap-2.5">
          <div className="flex-1">
            <label htmlFor="research-prompt-input" className="sr-only">
              Ask a research question
            </label>
            <textarea
              id="research-prompt-input"
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isGenerating}
              placeholder={`Ask about ${scopedDoc ? scopedDoc.fileName : 'all uploaded documents'}... (Enter to send, Shift + Enter for new line)`}
              className="w-full resize-none rounded-xl border border-line-strong bg-input px-3.5 py-2.5 text-sm text-[#F0F6FC] placeholder:text-[#64748B] focus:border-accent/60 focus:outline-none disabled:opacity-60"
            />
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isGenerating || !draft.trim()}
            aria-label="Send research query"
            className="inline-flex h-[46px] items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
