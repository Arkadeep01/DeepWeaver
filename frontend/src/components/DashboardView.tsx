import { ArrowUpRight, CheckCircle2, Clock, FileUp, MessageSquare, Sparkles } from 'lucide-react';
import type {
  AgentStreamState,
  FindingCard,
  ResearchDocument,
  RetrievalLogEntry,
  ViewId,
} from '../types/research';

interface DashboardViewProps {
  agents: AgentStreamState[];
  findings: FindingCard[];
  documents: ResearchDocument[];
  totalChunks: number;
  logs: RetrievalLogEntry[];
  onNavigate: (view: ViewId) => void;
  onRunFindingPrompt: (prompt: string) => void;
  onOpenUpload: () => void;
}

const HERO_BANNER = '/src/assets/images/cobalt_mesh_banner_1797687214608.jpg';

function statusMeta(status: AgentStreamState['status']): { label: string; colorClass: string; barClass: string } {
  switch (status) {
    case 'active':
      return {
        label: 'Running',
        colorClass: 'text-accent',
        barClass: 'bg-gradient-to-r from-primary to-accent progress-shimmer',
      };
    case 'complete':
      return {
        label: 'Ready',
        colorClass: 'text-accent-soft',
        barClass: 'bg-primary',
      };
    case 'error':
      return {
        label: 'Attention',
        colorClass: 'text-red-400',
        barClass: 'bg-red-500',
      };
    default:
      return {
        label: 'Standby',
        colorClass: 'text-[#64748B]',
        barClass: 'bg-panel-elevated',
      };
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function DashboardView({
  agents,
  findings,
  documents,
  totalChunks,
  logs,
  onNavigate,
  onRunFindingPrompt,
  onOpenUpload,
}: DashboardViewProps) {
  const activeCount = agents.filter((a) => a.status === 'active').length;

  return (
    <div className="space-y-8">
      {/* Focused Hero Header with Subtle Sapphire Fiber Backdrop */}
      <section className="relative overflow-hidden rounded-xl border border-line bg-panel">
        <img
          src={HERO_BANNER}
          alt=""
          referrerPolicy="no-referrer"
          className="theme-banner-filter absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-canvas/95 via-canvas-deep/85 to-canvas-deep/55" />

        <div className="relative flex flex-col gap-6 p-6 md:flex-row md:items-end md:justify-between md:p-8">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-medium text-accent-soft">
              Multi-research agent workspace · {documents.length} indexed sources · {totalChunks} chunks
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F0F6FC] text-balance sm:text-3xl">
              Parallel document ingestion, vector retrieval, and grounded synthesis
            </h1>
            <p className="text-sm leading-relaxed text-[#94A3B8]">
              Upload PDF, Markdown, TXT, CSV, or JSON files to chunk and embed automatically, then query a single source or your entire index with inspectable citations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-hover whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              Upload documents
            </button>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex items-center gap-2 rounded-lg border border-accent/35 bg-input/80 px-4 py-2.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              Open research chat
            </button>
          </div>
        </div>
      </section>

      {/* Active Research Streams — 4 Coordinated Agents Grid */}
      <section aria-labelledby="agents-grid-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 id="agents-grid-heading" className="font-display text-lg font-semibold text-[#F0F6FC]">
              Active research streams
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Live progress across all four pipeline agents · {activeCount > 0 ? `${activeCount} currently active` : 'All agents ready'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="text-xs font-medium text-accent-soft hover:text-accent transition-colors whitespace-nowrap"
          >
            View retrieval logs
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {agents.map((agent) => {
            const meta = statusMeta(agent.status);
            return (
              <article
                key={agent.id}
                className="flex flex-col justify-between rounded-xl border border-line bg-panel p-5 transition-colors hover:border-accent/35"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-medium ${meta.colorClass} inline-flex items-center gap-1.5`}>
                      {agent.status === 'complete' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {meta.label}
                    </span>
                    <span className="font-mono tabular-nums text-[#64748B]">
                      {Math.round(agent.progress)}%
                    </span>
                  </div>

                  <h3 className="mt-2.5 font-display text-base font-semibold text-[#F0F6FC]">
                    {agent.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                    {agent.role}
                  </p>
                </div>

                <div className="mt-5 space-y-2.5">
                  <div
                    className="relative h-1.5 w-full overflow-hidden rounded-full bg-input"
                    role="progressbar"
                    aria-valuenow={Math.round(agent.progress)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${agent.name} progress`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                      style={{ width: `${Math.max(4, Math.min(100, agent.progress))}%` }}
                    />
                  </div>

                  <p className="truncate text-xs text-[#CBD5E1]" title={agent.currentTask}>
                    {agent.currentTask}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-[#64748B]">
                    {agent.itemsProcessed}/{agent.totalItems} items · {agent.elapsedMs} ms
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Recent Findings Grid */}
      <section aria-labelledby="findings-grid-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 id="findings-grid-heading" className="font-display text-lg font-semibold text-[#F0F6FC]">
              Recent findings
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Synthesized evidence cards derived from your indexed knowledge base
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inspector')}
            className="text-xs font-medium text-accent-soft hover:text-accent transition-colors whitespace-nowrap"
          >
            Inspect chunks
          </button>
        </div>

        {findings.length === 0 ? (
          <div className="rounded-xl border border-line bg-panel p-8 text-center">
            <p className="text-sm text-[#94A3B8]">No findings recorded yet. Run a research query to populate this grid.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {findings.map((card) => (
              <article
                key={card.id}
                className="flex flex-col justify-between rounded-xl border border-line bg-panel p-5 transition-colors hover:border-accent/35"
              >
                <div>
                  <p className="text-xs text-[#64748B] tabular-nums">
                    {card.agentName} · {card.chunkCount} chunks · {formatTime(card.timestamp)}
                  </p>
                  <h3 className="mt-2 font-display text-base font-semibold leading-snug text-[#F0F6FC]">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
                    {card.summary}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-3">
                  <span className="truncate font-mono text-[11px] text-accent-soft">
                    {card.sourceDocs.join(', ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRunFindingPrompt(card.queryPrompt)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#E2E8F0] hover:text-accent transition-colors whitespace-nowrap shrink-0"
                  >
                    Explore
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recent Retrieval Snapshot Table (clean single-elevation hairline ledger) */}
      <section aria-labelledby="recent-retrievals-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="recent-retrievals-heading" className="font-display text-lg font-semibold text-[#F0F6FC]">
            Latest retrieval log
          </h2>
          <span className="font-mono text-xs tabular-nums text-[#64748B]">
            {logs.length} total queries
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          {logs.length === 0 ? (
            <div className="flex items-center gap-3 p-6 text-sm text-[#94A3B8]">
              <Sparkles className="h-4 w-4 text-accent-soft shrink-0" aria-hidden="true" />
              Run your first query in Research Chat to inspect retrieved chunks and sources.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[#64748B]">
                  <th className="px-4 py-3 font-medium">Query</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Scope</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Delivery</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Matched</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.slice(0, 5).map((entry) => (
                  <tr
                    key={entry.id}
                    onClick={() => onNavigate('logs')}
                    className="cursor-pointer transition-colors hover:bg-panel-elevated"
                  >
                    <td className="max-w-xs truncate px-4 py-3 text-[#E2E8F0]">{entry.query}</td>
                    <td className="px-4 py-3 text-[#94A3B8] whitespace-nowrap">{entry.scopeLabel}</td>
                    <td className="px-4 py-3 font-mono text-accent-soft whitespace-nowrap">
                      {entry.mode === 'sse' ? 'SSE' : 'Batch'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {entry.retrieved.length}/{entry.totalChunksScanned}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#64748B] whitespace-nowrap">
                      {entry.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
