import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export const panel = 'rounded-xl border border-line bg-panel p-5';
export const action = 'rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed';
export const secondary = 'rounded-lg border border-line-strong bg-panel px-3.5 py-2 text-xs font-medium text-[#E2E8F0] hover:border-accent/50 hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed';
export const field = 'rounded-lg border border-line-strong bg-input px-3 py-2 text-sm text-[#F0F6FC] focus:outline-none focus:border-accent disabled:opacity-40';
export function SectionTitle({ title, children }: {title: string; children?: ReactNode}) {
  return <div><h1 className="font-display text-2xl font-semibold text-[#F0F6FC]">{title}</h1>{children && <p className="mt-1 text-sm text-[#94A3B8]">{children}</p>}</div>;
}
export function Empty({ children }: {children: ReactNode}) {
  return <div className={panel + ' text-center text-sm text-[#94A3B8] py-12'}>{children}</div>;
}
export function Status({ value }: {value: string}) {
  const tone = value === 'completed' || value === 'ok' ? 'text-emerald-300' : ['failed','interrupted'].includes(value) ? 'text-red-300' : 'text-accent-soft';
  return <span className={'rounded border border-line px-2 py-1 text-xs font-mono ' + tone}>{value}</span>;
}
export function Markdown({ content }: {content: string}) {
  return <div className="research-prose break-words text-sm leading-relaxed"><ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={['img']} components={{a:({node,...props})=><a {...props} target="_blank" rel="noopener noreferrer"/>}}>{content}</ReactMarkdown></div>;
}
export function When({ iso }: {iso: string | null}) { return <>{iso ? new Date(iso).toLocaleString() : 'Not available'}</>; }
