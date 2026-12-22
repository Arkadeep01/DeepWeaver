import { useState, type FormEvent } from 'react';
import {
  Activity,
  Brain,
  Database,
  FileSearch,
  LayoutGrid,
  MessageSquare,
  Plus,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ThemeSwitcher } from './ThemeSwitcher';
import type { ChatSession, MemoryItem, ViewId } from '../types/research';
import type { ThemeId } from '../utils/theme';

interface SidebarProps {
  activeView: ViewId;
  onSelectView: (view: ViewId) => void;
  documentCount: number;
  chunkCount: number;
  logCount: number;
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  onClearAllSessions: () => void;
  memories: MemoryItem[];
  onAddMemory: (label: string, content: string) => void;
  onToggleMemory: (id: string) => void;
  onDeleteMemory: (id: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isIntroDocking: boolean;
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
}

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: typeof LayoutGrid }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'knowledge', label: 'Knowledge Base', icon: Database },
  { id: 'chat', label: 'Research Chat', icon: MessageSquare },
  { id: 'inspector', label: 'Chunk Inspector', icon: FileSearch },
  { id: 'logs', label: 'Retrieval Logs', icon: ScrollText },
];

export function Sidebar({
  activeView,
  onSelectView,
  documentCount,
  chunkCount,
  logCount,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onClearAllSessions,
  memories,
  onAddMemory,
  onToggleMemory,
  onDeleteMemory,
  mobileOpen,
  onCloseMobile,
  isIntroDocking,
  theme,
  onChangeTheme,
}: SidebarProps) {
  const [addingMemory, setAddingMemory] = useState(false);
  const [memLabel, setMemLabel] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memError, setMemError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const handleMemorySubmit = (e: FormEvent) => {
    e.preventDefault();
    const label = memLabel.trim();
    const content = memContent.trim();
    if (!label || !content) {
      setMemError('Enter both a short title and memory note.');
      return;
    }
    onAddMemory(label, content);
    setMemLabel('');
    setMemContent('');
    setMemError('');
    setAddingMemory(false);
  };

  const countFor = (id: ViewId): number | null => {
    if (id === 'knowledge') return documentCount;
    if (id === 'inspector') return chunkCount;
    if (id === 'logs') return logCount;
    return null;
  };

  const sidebarBody = (
    <div className="flex h-full flex-col bg-sidebar border-r border-line">
      {/* Permanent Brand Anchor */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-line shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectView('dashboard');
            onCloseMobile();
          }}
          data-brand-anchor="true"
          className="text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent rounded-md transition-opacity duration-200"
          style={{ opacity: isIntroDocking ? 0 : 1 }}
          aria-label="DeepWeaver home"
        >
          <BrandLogo size="sm" />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-primary/10 hover:text-[#F0F6FC] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary nav */}
      <nav aria-label="Workspace navigation" className="px-3 py-4 border-b border-line shrink-0">
        <ul className="space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            const count = countFor(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectView(id);
                    onCloseMobile();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    active
                      ? 'bg-primary/20 text-[#F0F6FC] ring-1 ring-inset ring-accent/40'
                      : 'text-[#94A3B8] hover:bg-panel-elevated hover:text-[#E2E8F0]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-accent' : 'text-[#64748B]'}`}
                      aria-hidden="true"
                    />
                    {label}
                  </span>
                  {count !== null && (
                    <span className="font-mono text-xs tabular-nums text-[#64748B]">
                      {count}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Scrollable History & Memory */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Persistent Memory Bank */}
        <section aria-labelledby="sidebar-memory-heading">
          <div className="flex items-center justify-between px-2 mb-2">
            <h2
              id="sidebar-memory-heading"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#94A3B8]"
            >
              <Brain className="h-3.5 w-3.5 text-accent-soft" aria-hidden="true" />
              Memory ({memories.filter((m) => m.active).length}/{memories.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setAddingMemory((prev) => !prev);
                setMemError('');
              }}
              aria-label="Add memory note"
              className="rounded p-1 text-[#94A3B8] hover:bg-primary/15 hover:text-accent transition-colors"
            >
              {addingMemory ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            </button>
          </div>

          {addingMemory && (
            <form
              onSubmit={handleMemorySubmit}
              className="mb-3 rounded-lg border border-line-strong bg-panel p-2.5 space-y-2"
            >
              <label className="sr-only" htmlFor="memory-label-input">
                Memory title
              </label>
              <input
                id="memory-label-input"
                type="text"
                value={memLabel}
                onChange={(e) => setMemLabel(e.target.value)}
                placeholder="Short title"
                maxLength={120}
                className="w-full rounded-md border border-line-strong bg-input px-2.5 py-1.5 text-xs text-[#F0F6FC] placeholder:text-[#64748B] focus:border-accent/60 focus:outline-none"
              />
              <label className="sr-only" htmlFor="memory-content-input">
                Memory note content
              </label>
              <textarea
                id="memory-content-input"
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Constraint or fact for agents..."
                rows={2}
                maxLength={800}
                className="w-full resize-none rounded-md border border-line-strong bg-input px-2.5 py-1.5 text-xs text-[#F0F6FC] placeholder:text-[#64748B] focus:border-accent/60 focus:outline-none"
              />
              {memError && <p className="text-[11px] text-red-400">{memError}</p>}
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingMemory(false)}
                  className="rounded-md px-2.5 py-1 text-[11px] text-[#94A3B8] hover:text-[#F0F6FC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-on-primary hover:bg-primary-hover"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {memories.length === 0 ? (
            <p className="px-2 text-xs text-[#64748B]">No saved memory notes yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {memories.map((mem) => (
                <li
                  key={mem.id}
                  className="group rounded-lg border border-line bg-panel/80 px-2.5 py-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex flex-1 cursor-pointer items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={mem.active}
                        onChange={() => onToggleMemory(mem.id)}
                        aria-label={`Include memory "${mem.label}" in prompts`}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-line-strong bg-input shrink-0"
                        style={{ accentColor: 'var(--ci-accent)' }}
                      />
                      <span className="min-w-0">
                        <span
                          className={`block truncate text-xs font-medium ${
                            mem.active ? 'text-[#E2E8F0]' : 'text-[#64748B]'
                          }`}
                        >
                          {mem.label}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-[#64748B]">
                          {mem.content}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(mem.id)}
                      aria-label={`Delete memory "${mem.label}"`}
                      className="rounded p-1 text-[#64748B] opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Chat History */}
        <section aria-labelledby="sidebar-history-heading">
          <div className="flex items-center justify-between px-2 mb-2">
            <h2
              id="sidebar-history-heading"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#94A3B8]"
            >
              <Activity className="h-3.5 w-3.5 text-accent-soft" aria-hidden="true" />
              Chat History
            </h2>
            <button
              type="button"
              onClick={() => {
                onNewSession();
                onSelectView('chat');
                onCloseMobile();
              }}
              aria-label="Start new chat session"
              className="rounded p-1 text-[#94A3B8] hover:bg-primary/15 hover:text-accent transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {sessions.length === 0 ? (
            <p className="px-2 text-xs text-[#64748B]">No chat sessions yet.</p>
          ) : (
            <ul className="space-y-1">
              {sessions.map((sess) => {
                const isSelected = sess.id === activeSessionId && activeView === 'chat';
                return (
                  <li key={sess.id} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSession(sess.id);
                        onSelectView('chat');
                        onCloseMobile();
                      }}
                      className={`flex-1 truncate rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-primary/20 text-[#F0F6FC] font-medium'
                          : 'text-[#94A3B8] hover:bg-panel-elevated hover:text-[#E2E8F0]'
                      }`}
                    >
                      {sess.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(sess.id)}
                      aria-label={`Delete chat "${sess.title}"`}
                      className="rounded p-1.5 text-[#64748B] opacity-0 transition-opacity hover:text-red-400 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {sessions.length > 0 && (
            <div className="mt-2 px-2">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="text-[11px] text-[#64748B] hover:text-red-400 transition-colors"
                >
                  Clear history
                </button>
              ) : (
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-[#CBD5E1]">Clear all?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllSessions();
                      setConfirmClear(false);
                    }}
                    className="font-medium text-red-400 hover:text-red-300"
                  >
                    Confirm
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
          )}
        </section>
      </div>

      {/* Mobile theme picker */}
      <div className="border-t border-line px-3 py-2.5 flex items-center justify-between sm:hidden shrink-0">
        <span className="text-xs text-[#94A3B8]">Theme</span>
        <ThemeSwitcher theme={theme} onChange={onChangeTheme} />
      </div>

            <div className="border-t border-line p-3 shrink-0">
        <p className="text-center text-[11px] text-[#64748B]">Local workspace</p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:flex lg:w-[268px] lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarBody}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="fixed inset-0 bg-canvas/80 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
