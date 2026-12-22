import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import type { DocumentChunk, ResearchDocument } from '../types/research';
import { formatBytes, searchChunksByText } from '../utils/rag';

interface ChunkInspectorViewProps {
  documents: ResearchDocument[];
  chunks: DocumentChunk[];
  selectedDocId: string | null;
  highlightedChunkId: string | null;
  onSelectDoc: (docId: string | null) => void;
}

function highlightMatches(text: string, query: string): ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark key={idx} className="rounded bg-accent/25 px-0.5 text-[#F0F6FC]">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function VectorSparkline({ values }: { values: number[] }) {
  const sample = values.slice(0, 64);
  const maxAbs = Math.max(0.05, ...sample.map((v) => Math.abs(v)));
  return (
    <div
      className="flex h-11 w-full items-center justify-between gap-[3px] rounded-lg border border-line bg-input px-3 py-1.5"
      aria-label="Normalized embedding vector preview"
    >
      {sample.map((val, idx) => {
        const h = Math.max(14, Math.round((Math.abs(val) / maxAbs) * 100));
        const positive = val >= 0;
        return (
          <span
            key={idx}
            className={`flex-1 rounded-full ${positive ? 'bg-accent' : 'bg-primary'}`}
            style={{ height: `${h}%`, opacity: positive ? 0.92 : 0.72 }}
          />
        );
      })}
    </div>
  );
}

export function ChunkInspectorView({
  documents,
  chunks,
  selectedDocId,
  highlightedChunkId,
  onSelectDoc,
}: ChunkInspectorViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    highlightedChunkId ? new Set([highlightedChunkId]) : new Set(),
  );

  const selectedDoc = selectedDocId ? documents.find((d) => d.id === selectedDocId) : null;

  const filtered = useMemo(
    () => searchChunksByText(chunks, searchQuery, selectedDocId),
    [chunks, searchQuery, selectedDocId],
  );

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F0F6FC]">
          Chunk inspector
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Inspect document metadata, search across indexed chunks, and review embedding vector signatures.
        </p>
      </div>

      {/* Filter & Search controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <label htmlFor="chunk-search-input" className="sr-only">
            Search chunks
          </label>
          <input
            id="chunk-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search text, filenames, or keywords across chunks..."
            className="w-full rounded-lg border border-line-strong bg-panel py-2.5 pl-9 pr-3 text-sm text-[#F0F6FC] placeholder:text-[#64748B] focus:border-accent/60 focus:outline-none"
          />
        </div>

        <label htmlFor="inspector-doc-filter" className="sr-only">
          Filter by document
        </label>
        <div className="relative sm:w-64">
          <select
            id="inspector-doc-filter"
            value={selectedDocId ?? ''}
            onChange={(e) => onSelectDoc(e.target.value || null)}
            className="w-full appearance-none rounded-lg border border-line-strong bg-panel py-2.5 pl-3 pr-9 text-sm text-[#F0F6FC] focus:border-accent/60 focus:outline-none"
          >
            <option value="">All documents ({chunks.length} chunks)</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.fileName} ({doc.chunkCount})
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Selected Document Metadata Strip */}
      {selectedDoc && (
        <section className="rounded-xl border border-line bg-sidebar p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-[#F0F6FC]">
                {selectedDoc.title}
              </h2>
              <p className="text-xs text-[#94A3B8]">{selectedDoc.summary}</p>
            </div>
            <span className="font-mono text-xs text-accent-soft whitespace-nowrap">
              {selectedDoc.fileName}
            </span>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-5 text-xs">
            <div>
              <dt className="text-[#64748B]">Format</dt>
              <dd className="mt-0.5 font-mono uppercase text-[#E2E8F0]">{selectedDoc.format}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">File size</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-[#E2E8F0]">
                {formatBytes(selectedDoc.sizeBytes)}
              </dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Chunks</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-[#E2E8F0]">{selectedDoc.chunkCount}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Tokens</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-[#E2E8F0]">
                {selectedDoc.tokenCount.toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Vector dims</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-accent">{selectedDoc.vectorDims}</dd>
            </div>
          </dl>
        </section>
      )}

      {/* Results count */}
      <p className="text-xs text-[#64748B] tabular-nums">
        Showing {filtered.length} {filtered.length === 1 ? 'chunk' : 'chunks'}
        {searchQuery.trim() ? ` matching "${searchQuery.trim()}"` : ''}
      </p>

      {/* Chunk cards */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel p-10 text-center text-sm text-[#94A3B8]">
          No chunks match your current filter. Try clearing the search term or selecting another document.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ chunk, matchCount }) => {
            const isHighlighted = chunk.id === highlightedChunkId;
            const expanded = expandedIds.has(chunk.id) || isHighlighted;
            return (
              <article
                key={chunk.id}
                className={`rounded-xl border bg-panel transition-colors ${
                  isHighlighted
                    ? 'border-accent/60'
                    : 'border-line hover:border-accent/35'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
                  <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                    <span className="font-mono font-medium text-accent">
                      #{chunk.chunkIndex + 1}
                    </span>
                    <span className="text-[#475569]" aria-hidden="true">·</span>
                    <span className="truncate font-mono text-[#E2E8F0]">{chunk.fileName}</span>
                    <span className="text-[#475569]" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[#64748B]">
                      {chunk.tokenCount} tok
                    </span>
                    <span className="text-[#475569]" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[#64748B]">
                      chars {chunk.charStart}–{chunk.charEnd}
                    </span>
                    {matchCount > 0 && (
                      <>
                        <span className="text-[#475569]" aria-hidden="true">·</span>
                        <span className="text-accent-soft">{matchCount} matches</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleExpanded(chunk.id)}
                    className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-accent"
                  >
                    {expanded ? 'Collapse' : 'Inspect vector'}
                    {expanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="p-4 space-y-3">
                  <p className={`whitespace-pre-wrap text-xs leading-relaxed text-[#CBD5E1] ${expanded ? '' : 'line-clamp-3'}`}>
                    {highlightMatches(chunk.content, searchQuery)}
                  </p>

                  {chunk.keywords.length > 0 && (
                    <p className="text-[11px] text-[#64748B]">
                      Keywords: {chunk.keywords.join(' · ')}
                    </p>
                  )}

                  {expanded && (
                    <div className="border-t border-line pt-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                        <span>
                          Embedding vector waveform ({Math.min(64, chunk.embedding.length)} of {chunk.embedding.length} dims ·{' '}
                          {chunk.vectorMode === 'gemini' ? 'Gemini vector' : 'Seed preview vector'})
                        </span>
                        <span className="font-mono text-[#64748B]">{chunk.id}</span>
                      </div>
                      <VectorSparkline values={chunk.embedding} />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
