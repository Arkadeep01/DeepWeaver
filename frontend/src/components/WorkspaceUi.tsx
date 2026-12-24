import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export const panel = 'rounded-xl border border-line bg-panel p-5';
export const action = 'rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed';
export const secondary = 'rounded-lg border border-line-strong bg-panel px-3.5 py-2 text-xs font-medium text-[var(--ci-foreground-secondary)] hover:border-accent/50 hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed';
export const field = 'rounded-lg border border-line-strong bg-input px-3 py-2 text-sm text-[var(--ci-foreground)] focus:outline-none focus:border-accent disabled:opacity-40';
export function SectionTitle({ title, children }: {title: string; children?: ReactNode}) {
  return <div><h1 className="font-display text-2xl font-semibold text-[var(--ci-foreground)]">{title}</h1>{children && <p className="mt-1 text-sm text-[var(--ci-foreground-muted)]">{children}</p>}</div>;
}
export function Empty({ children }: {children: ReactNode}) {
  return <div className={panel + ' text-center text-sm text-[var(--ci-foreground-muted)] py-12'}>{children}</div>;
}
export function Status({ value }: {value: string}) {
  const tone = value === 'completed' || value === 'ok' ? 'text-emerald-300' : ['failed','interrupted'].includes(value) ? 'text-red-300' : 'text-accent-soft';
  return <span className={'rounded border border-line px-2 py-1 text-xs font-mono ' + tone}>{value}</span>;
}

export function parseScore(content: string | null): number | null {
  if (!content) return null;
  const match = content.match(/Score:\s*([\d.]+)\s*\/\s*10\b/i);
  if (!match) return null;
  const s = parseFloat(match[1]);
  if (!isFinite(s) || s < 0 || s > 10) return null;
  return s;
}

export function getScoreStyle(score: number) {
  if (score === 10) return {
    rating: 'Great',
    tint: 'bg-score-great/10 border-score-great/30 text-score-great-text',
    track: 'border-score-great/30 bg-score-great/5',
    bar: 'bg-score-great',
  };
  if (score >= 8) return {
    rating: 'Good',
    tint: 'bg-score-good/10 border-score-good/30 text-score-good-text',
    track: 'border-score-good/30 bg-score-good/5',
    bar: 'bg-score-good',
  };
  if (score >= 5) return {
    rating: 'Moderate',
    tint: 'bg-score-moderate/10 border-score-moderate/30 text-score-moderate-text',
    track: 'border-score-moderate/30 bg-score-moderate/5',
    bar: 'bg-score-moderate',
  };
  return {
    rating: 'Very Low',
    tint: 'bg-score-very-low/10 border-score-very-low/30 text-score-very-low-text',
    track: 'border-score-very-low/30 bg-score-very-low/5',
    bar: 'bg-score-very-low',
  };
}

export function CriticScore({ content }: { content: string | null }) {
  const score = parseScore(content);
  if (score === null) {
    return <span className="rounded border border-line px-2 py-1 text-xs font-mono text-[var(--ci-foreground-muted)]">Score: N/A</span>;
  }
  const { rating, tint, track, bar } = getScoreStyle(score);
  const pct = Math.round((score / 10) * 100);
  return (
    <div className="flex items-center gap-3 mb-3">
      <span className={`rounded border px-2 py-1 text-xs font-mono font-semibold ${tint}`}>{score}/10</span>
      <span className={`rounded border px-2 py-1 text-xs font-mono ${tint}`}>{rating}</span>
      <div className={`flex-1 h-1.5 rounded-full border overflow-hidden ${track}`}>
        <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
export function Markdown({ content }: {content: string}) {
  return <div className="research-prose break-words text-sm leading-relaxed"><ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={['img']} components={{a:({node,...props})=><a {...props} target="_blank" rel="noopener noreferrer"/>}}>{content}</ReactMarkdown></div>;
}
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={'animate-pulse rounded-md bg-[var(--ci-line-strong)] ' + className}/>;
}
export function When({ iso }: {iso: string | null}) { return <>{iso ? new Date(iso).toLocaleString() : 'Not available'}</>; }
