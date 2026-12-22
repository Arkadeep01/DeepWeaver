import { ArrowUpRight, Clock, Layers } from 'lucide-react';
import type { RetrievalLogEntry } from '../types/research';

interface RetrievalLogsViewProps {
  logs: RetrievalLogEntry[];
  onInspectChunk: (docId: string, chunkId: string) => void;
}

export function RetrievalLogsView({ logs, onInspectChunk }: RetrievalLogsViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F0F6FC]">
            Retrieval logs
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Chronological trace of chunks, source documents, relevance scores, and agent execution stages.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#64748B]">
          {logs.length} recorded queries
        </span>
      </div>

      {logs.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel p-10 text-center text-sm text-[#94A3B8]">
          No retrieval traces yet. Ask a question in Research Chat to record retrieved chunks and sources.
        </div>
      ) : (
        <div className="space-y-5">
          {logs.map((entry) => (
            <article
              key={entry.id}
              className="rounded-xl border border-line bg-panel overflow-hidden"
            >
              <header className="border-b border-line bg-sidebar px-5 py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span className="inline-flex items-center gap-2">
                    <span className="font-mono text-accent-soft">
                      {entry.mode === 'sse' ? 'SSE Stream' : 'Batch'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.scopeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {entry.totalChunksScanned} scanned
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {entry.latencyMs} ms
                  </span>
                </div>
                <h2 className="font-display text-base font-semibold text-[#F0F6FC]">
                  {entry.query}
                </h2>
              </header>

              {/* Agent pipeline stages */}
              {entry.agentStages.length > 0 && (
                <div className="grid grid-cols-1 gap-3 border-b border-line px-5 py-3.5 sm:grid-cols-3 bg-canvas-deep">
                  {entry.agentStages.map((stage, idx) => (
                    <div key={idx} className="space-y-0.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#CBD5E1]">{stage.agent}</span>
                        <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                          {stage.durationMs} ms
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B]">{stage.detail}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Retrieved chunks table */}
              <div className="p-4 sm:p-5 space-y-2.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[#94A3B8]">
                  <Layers className="h-3.5 w-3.5 text-accent-soft" aria-hidden="true" />
                  Retrieved chunks ({entry.retrieved.length})
                </p>

                {entry.retrieved.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No chunks matched this scope.</p>
                ) : (
                  <div className="divide-y divide-line rounded-lg border border-line bg-input">
                    {entry.retrieved.map((chunk, idx) => (
                      <div
                        key={`${entry.id}_${chunk.chunkId}`}
                        className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono text-accent">Rank {idx + 1}</span>
                            <span className="text-[#475569]" aria-hidden="true">·</span>
                            <span className="truncate font-mono text-[#E2E8F0]">
                              {chunk.fileName} (chunk #{chunk.chunkIndex + 1})
                            </span>
                            <span className="text-[#475569]" aria-hidden="true">·</span>
                            <span className="text-[#64748B] capitalize">{chunk.matchType}</span>
                          </div>
                          <p className="line-clamp-2 text-xs text-[#94A3B8]">
                            {chunk.excerpt}
                          </p>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <div className="w-24 space-y-1">
                            <div className="flex justify-between font-mono text-[11px] tabular-nums">
                              <span className="text-[#64748B]">Score</span>
                              <span className="text-accent-soft">{Math.round(chunk.score * 100)}%</span>
                            </div>
                            <div className="h-1 w-full rounded-full bg-panel">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-primary to-accent"
                                style={{ width: `${Math.max(4, Math.round(chunk.score * 100))}%` }}
                              />
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onInspectChunk(chunk.docId, chunk.chunkId)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#CBD5E1] hover:text-accent whitespace-nowrap"
                          >
                            Inspect
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
