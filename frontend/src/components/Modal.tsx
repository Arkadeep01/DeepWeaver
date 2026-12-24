import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  initialFocus?: RefObject<HTMLElement | null>;
  disableClose?: boolean;
}

export function Modal({ open, title, onClose, children, initialFocus, disableClose = false }: ModalProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useRef('modal-' + Math.random().toString(36).slice(2));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const disableCloseRef = useRef(disableClose);
  disableCloseRef.current = disableClose;

  useEffect(() => {
    if (open) { setRendered(true); setClosing(false); }
    else if (rendered) {
      setClosing(true);
      const timer = setTimeout(() => { setRendered(false); setClosing(false); }, 130);
      return () => clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered || closing) return;
    const previous = document.activeElement as HTMLElement | null;
    const target = initialFocus?.current ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? panelRef.current;
    target?.focus();
    if (initialFocus?.current instanceof HTMLInputElement) initialFocus.current.select();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableCloseRef.current) {
        e.preventDefault(); e.stopPropagation(); onCloseRef.current(); return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (!items.length) { e.preventDefault(); panelRef.current.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (previous && previous.isConnected) previous.focus();
    };
  }, [rendered, closing, initialFocus]);

  if (!rendered) return null;
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
    <div aria-hidden="true" onClick={() => { if (!disableClose) onClose(); }}
      className={'absolute inset-0 bg-black/60 backdrop-blur-sm ' + (closing ? 'modal-backdrop-out' : 'modal-backdrop-in')}/>
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId.current} tabIndex={-1}
      className={'relative w-full max-w-md rounded-xl border border-line-strong bg-panel p-5 shadow-2xl shadow-black/40 outline-none ' + (closing ? 'modal-panel-out' : 'modal-panel-in')}>
      <h2 id={titleId.current} className="font-display text-lg font-semibold text-[var(--ci-foreground)]">{title}</h2>
      {children}
    </div>
  </div>;
}
