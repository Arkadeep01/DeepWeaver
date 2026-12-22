import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSearch,
  FileText,
  FileUp,
  Loader2,
  MessageSquare,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ResearchDocument } from '../types/research';
import { formatBytes } from '../utils/rag';

interface KnowledgeBaseViewProps {
  documents: ResearchDocument[];
  isIndexing: boolean;
  indexingMessage: string;
  uploadError: string | null;
  onDismissError: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onCreateTextNote: (title: string, content: string, format: 'md' | 'txt') => void;
  onInspectDoc: (docId: string) => void;
  onQueryDoc: (docId: string) => void;
  onDeleteDoc: (docId: string) => void;
}

export function KnowledgeBaseView({
  documents,
  isIndexing,
  indexingMessage,
  uploadError,
  onDismissError,
  onUploadFiles,
  onCreateTextNote,
  onInspectDoc,
  onQueryDoc,
  onDeleteDoc,
}: KnowledgeBaseViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteFormat, setNoteFormat] = useState<'md' | 'txt'>('md');
  const [noteContent, setNoteContent] = useState('');
  const [noteError, setNoteError] = useState('');

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const handleNoteSubmit = (e: FormEvent) => {
    e.preventDefault();
    const title = noteTitle.trim();
    const content = noteContent.trim();
    if (!title || content.length < 20) {
      setNoteError('Enter a document title and at least 20 characters of text.');
      return;
    }
    onCreateTextNote(title, content, noteFormat);
    setNoteTitle('');
    setNoteContent('');
    setNoteError('');
    setShowNoteForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F0F6FC]">
            Knowledge base
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Upload multi-format files to automatically parse, chunk, vectorize, and index for retrieval.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNoteForm((prev) => !prev)}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-line-strong bg-panel px-3.5 py-2 text-xs font-medium text-[#E2E8F0] hover:border-accent/50 hover:text-accent transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Paste text source
        </button>
      </div>

      {/* Multi-format dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
          dragging
            ? 'border-accent bg-accent/10'
            : 'border-line-strong bg-panel hover:border-accent/45'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.md,.markdown,.txt,.csv,.json"
          className="sr-only"
          aria-label="Upload research documents"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-accent">
          {isIndexing ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <FileUp className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
        <h2 className="mt-4 font-display text-base font-semibold text-[#F0F6FC]">
          {isIndexing ? 'Auto-indexing in progress' : 'Drop PDF, Markdown, TXT, CSV, or JSON files'}
        </h2>
        <p className="mt-1.5 text-xs text-[#94A3B8]">
          {isIndexing
            ? indexingMessage
            : 'Maximum 8 MB per file · Automatically parsed, split with overlap, and vectorized'}
        </p>
        <button
          type="button"
          disabled={isIndexing}
          onClick={() => inputRef.current?.click()}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover transition-colors disabled:opacity-50"
        >
          Select files to upload
        </button>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-500/35 bg-red-950/35 px-4 py-3 text-xs text-red-200"
        >
          <span className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            {uploadError}
          </span>
          <button
            type="button"
            onClick={onDismissError}
            className="text-red-300 hover:text-white shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {showNoteForm && (
        <form
          onSubmit={handleNoteSubmit}
          className="rounded-xl border border-line-strong bg-panel p-5 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="note-title" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Document title
              </label>
              <input
                id="note-title"
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="e.g. Architecture Review Notes"
                maxLength={120}
                className="w-full rounded-lg border border-line-strong bg-input px-3 py-2 text-sm text-[#F0F6FC] placeholder:text-[#64748B] focus:border-accent/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="note-format" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Format
              </label>
              <select
                id="note-format"
                value={noteFormat}
                onChange={(e) => setNoteFormat(e.target.value as 'md' | 'txt')}
                className="w-full rounded-lg border border-line-strong bg-input px-3 py-2 text-sm text-[#F0F6FC] focus:border-accent/60 focus:outline-none"
              >
                <option value="md">Markdown (.md)</option>
                <option value="txt">Plain text (.txt)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="note-content" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Source content
            </label>
            <textarea
              id="note-content"
              rows={5}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Paste notes, transcript excerpts, or technical documentation..."
              className="w-full rounded-lg border border-line-strong bg-input px-3 py-2 text-sm text-[#F0F6FC] placeholder:text-[#64748B] focus:border-accent/60 focus:outline-none"
            />
          </div>

          {noteError && <p className="text-xs text-red-400">{noteError}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNoteForm(false)}
              className="rounded-lg px-4 py-2 text-xs text-[#94A3B8] hover:text-[#F0F6FC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isIndexing}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50"
            >
              Index text source
            </button>
          </div>
        </form>
      )}

      {/* Document Registry */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-lg font-semibold text-[#F0F6FC]">
            Indexed documents
          </h2>
          <span className="font-mono text-xs tabular-nums text-[#64748B]">
            {documents.length} sources
          </span>
        </div>

        {documents.length === 0 ? (
          <div className="rounded-xl border border-line bg-panel p-10 text-center text-sm text-[#94A3B8]">
            No documents indexed yet. Upload a file above to build your research knowledge base.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-panel">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[#64748B]">
                  <th className="px-4 py-3 font-medium">Document</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Format</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Size</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Chunks</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Tokens</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-panel-elevated transition-colors">
                    <td className="px-4 py-3.5 max-w-sm">
                      <div className="flex items-start gap-2.5">
                        <FileText className="mt-0.5 h-4 w-4 text-accent-soft shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#F0F6FC]">{doc.title}</p>
                          <p className="truncate font-mono text-[11px] text-[#64748B]">{doc.fileName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono uppercase text-[#94A3B8] whitespace-nowrap">
                      {doc.format}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {formatBytes(doc.sizeBytes)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {doc.chunkCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {doc.tokenCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {doc.status === 'ready' ? (
                        <span className="inline-flex items-center gap-1 text-accent-soft">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Ready
                        </span>
                      ) : doc.status === 'indexing' ? (
                        <span className="inline-flex items-center gap-1 text-accent">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          Indexing
                        </span>
                      ) : (
                        <span className="text-red-400">Error</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectDoc(doc.id)}
                          aria-label={`Inspect chunks for ${doc.title}`}
                          className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:border-accent/50 hover:text-accent transition-colors"
                        >
                          <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                          Chunks
                        </button>
                        <button
                          type="button"
                          onClick={() => onQueryDoc(doc.id)}
                          aria-label={`Query ${doc.title}`}
                          className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:border-accent/50 hover:text-accent transition-colors"
                        >
                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          Query
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDoc(doc.id)}
                          aria-label={`Delete ${doc.title}`}
                          className="rounded-md p-1.5 text-[#64748B] hover:bg-red-500/10 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
