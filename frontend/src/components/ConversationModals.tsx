import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Conversation } from '../types/backend';
import { action, field, secondary } from './WorkspaceUi';
import { Modal } from './Modal';

export function RenameConversationModal({ open, conversation, onClose, onSave }: {
  open: boolean; conversation: Conversation | null; onClose: () => void; onSave: (title: string) => Promise<string | null>;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && conversation) { setName(conversation.title); setError(''); setSaving(false); }
  }, [open, conversation?.id]);

  const trimmed = name.trim();
  const invalid = !trimmed || trimmed.length > 200 || trimmed === conversation?.title || saving;
  const submit = async () => {
    if (invalid || !conversation) return;
    setSaving(true); setError('');
    const err = await onSave(trimmed);
    setSaving(false);
    if (err) setError(err);
    else onClose();
  };
  return <Modal open={open} title="Rename conversation" onClose={onClose} initialFocus={inputRef} disableClose={saving}>
    <form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <label className="block text-xs text-[var(--ci-foreground-muted)]">Conversation name
        <input ref={inputRef} value={name} disabled={saving} maxLength={200} onChange={e => setName(e.target.value)} className={field + ' mt-1 w-full'}/>
      </label>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondary} disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className={action + ' inline-flex items-center gap-1.5'} disabled={invalid}>
          {saving && <Loader2 size={14} className="animate-spin"/>}Save
        </button>
      </div>
    </form>
  </Modal>;
}

export function DeleteConversationModal({ open, conversation, onClose, onDelete }: {
  open: boolean; conversation: Conversation | null; onClose: () => void; onDelete: () => Promise<string | null>;
}) {
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (open) { setError(''); setDeleting(false); } }, [open]);

  const remove = async () => {
    if (deleting) return;
    setDeleting(true); setError('');
    const err = await onDelete();
    setDeleting(false);
    if (err) setError(err);
    else onClose();
  };
  return <Modal open={open} title="Delete conversation?" onClose={onClose} initialFocus={cancelRef} disableClose={deleting}>
    <div className="mt-4 space-y-4">
      <p className="text-sm font-medium text-[var(--ci-foreground)] break-words">{conversation?.title}</p>
      <p className="text-sm text-[var(--ci-foreground-muted)]">This permanently deletes the conversation and all its saved results, including messages and research artifacts. This action cannot be undone.</p>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex justify-end gap-2">
        <button ref={cancelRef} type="button" className={secondary} disabled={deleting} onClick={onClose}>Cancel</button>
        <button type="button" disabled={deleting} onClick={() => void remove()}
          className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5">
          {deleting && <Loader2 size={14} className="animate-spin"/>}{deleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </div>
  </Modal>;
}
