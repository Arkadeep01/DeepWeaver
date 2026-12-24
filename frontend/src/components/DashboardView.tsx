import { Activity, ArrowRight, ArrowUpRight, Cloud, Database, FileText, Layers, MessageSquare, MessagesSquare, Server } from 'lucide-react';
import type { Conversation, Thread, ViewId } from '../types/backend';
import { action, secondary, panel, Empty, Status, When, Skeleton } from './WorkspaceUi';

type Tone = 'healthy' | 'degraded' | 'unavailable' | 'unknown';
const toneStyle: Record<Tone, { text: string; dot: string; border: string }> = {
  healthy: { text: 'text-health-healthy', dot: 'bg-health-healthy', border: 'border-health-healthy/30' },
  degraded: { text: 'text-health-degraded', dot: 'bg-health-degraded', border: 'border-health-degraded/30' },
  unavailable: { text: 'text-health-unavailable', dot: 'bg-health-unavailable', border: 'border-health-unavailable/30' },
  unknown: { text: 'text-health-unknown', dot: 'bg-health-unknown', border: 'border-health-unknown/30' },
};
function healthTone(value: string): Tone {
  const v = value.toLowerCase().trim();
  if (!v || v === 'checking' || v === 'unknown') return 'unknown';
  if (v.includes('unavailable') || v.includes('failed') || v.includes('error')) return 'unavailable';
  if (v.includes('degraded') || v.includes('unverified') || v.includes('slow')) return 'degraded';
  if (v === 'ok' || v.includes('ok')) return 'healthy';
  return 'unknown';
}
function NeuralIllustration() {
  return <svg viewBox="0 0 320 200" fill="none" aria-hidden="true" className="h-48 w-72 text-accent opacity-45">
    <g stroke="currentColor" strokeWidth="1" opacity="0.5">
      <path d="M36 52 L126 36 M36 52 L126 100 M36 52 L126 164 M36 100 L126 36 M36 100 L126 100 M36 100 L126 164 M36 148 L126 36 M36 148 L126 100 M36 148 L126 164"/>
      <path d="M126 36 L224 64 M126 36 L224 136 M126 100 L224 64 M126 100 L224 136 M126 164 L224 64 M126 164 L224 136"/>
      <path d="M224 64 L292 100 M224 136 L292 100"/>
    </g>
    <g fill="var(--ci-panel)" stroke="currentColor" strokeWidth="1.5">
      <circle cx="36" cy="52" r="4"/><circle cx="36" cy="100" r="4"/><circle cx="36" cy="148" r="4"/>
      <circle cx="126" cy="36" r="5"/><circle cx="126" cy="100" r="6"/><circle cx="126" cy="164" r="5"/>
      <circle cx="224" cy="64" r="5"/><circle cx="224" cy="136" r="5"/>
    </g>
    <circle cx="292" cy="100" r="7" fill="currentColor" opacity="0.85"/>
    <circle cx="126" cy="100" r="2.5" fill="currentColor"/>
  </svg>;
}
export function DashboardView({ conversations, thread, health, busy, onNavigate, onInspect }: {
  conversations: Conversation[]; thread: Thread|null; health:{api:string;db:string}; busy:boolean;
  onNavigate:(v:ViewId)=>void; onInspect:(id:string)=>void;
}) {
  const runs=thread?.runs??[];
  const reports=runs.filter(r=>r.status==='completed'&&r.report);
  const dbParts=health.db.split('·').map(s=>s.trim());
  const dbStatus=dbParts[0]??'';
  const provider=dbParts[1]??'Unknown';
  const apiTone=healthTone(health.api);
  const dbTone=healthTone(dbStatus);
  const providerTone=provider==='Unknown'?'unknown':dbTone;
  const overall:Tone=apiTone==='unavailable'||dbTone==='unavailable'?'unavailable'
    :apiTone==='degraded'||dbTone==='degraded'?'degraded'
    :apiTone==='healthy'&&dbTone==='healthy'?'healthy':'unknown';
  const overallLabel=overall==='healthy'?'All systems operational'
    :overall==='unavailable'?'Service unavailable'
    :overall==='degraded'?'Degraded performance'
    :busy||/checking/i.test(health.api+' '+health.db)?'Checking status…':'Status unknown';
  const statusItems=[
    {icon:Server,label:'Backend API',caption:'Live API connection',value:health.api,tone:apiTone},
    {icon:Database,label:'Database',caption:'Storage connection',value:dbStatus||'Unknown',tone:dbTone},
    {icon:Cloud,label:'Database Provider',caption:'Active data store',value:provider,tone:providerTone},
  ];
  return <div className="space-y-8">
    <section className="hero-surface relative overflow-hidden rounded-xl border border-line bg-panel">
      <div className="relative grid gap-6 p-6 md:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="max-w-2xl space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">AI-Powered Research Workspace</p>
          <h1 className="font-display text-2xl font-semibold leading-tight tracking-tight text-[var(--ci-foreground)] sm:text-3xl">Research, evidence and conversational intelligence</h1>
          <p className="text-sm leading-relaxed text-[var(--ci-foreground-muted)]">Run web research, inspect saved artifacts, and ask follow-up questions about a selected report.</p>
          <button className={action+' group mt-2 inline-flex items-center gap-2 transition-all duration-200 hover:bg-primary-hover hover:shadow-sm hover:shadow-primary/30 active:scale-[0.99]'}
            onClick={()=>onNavigate('chat')}>
            <MessageSquare size={16}/>Research Chat<ArrowRight size={14} className="opacity-75 transition-transform duration-200 group-hover:translate-x-0.5"/>
          </button>
        </div>
        <div className="hidden sm:flex justify-center lg:justify-end"><NeuralIllustration/></div>
      </div>
    </section>
    <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {([[MessagesSquare,conversations.length,'Saved conversations'],[MessageSquare,thread?.messages.length??'—','Selected thread messages'],[FileText,reports.length,'Selected thread reports'],[Layers,runs.length,'Selected thread runs']] as const).map(([Icon,n,label])=>
        <div key={label} className="flex w-full min-w-0 items-center justify-between gap-4 rounded-xl border border-line bg-panel px-4 py-3">
          <div className="flex min-w-0 flex-col justify-between gap-2 self-stretch">
            <Icon size={16} className="shrink-0 text-accent-strong"/>
            <span className="text-[11px] font-medium leading-tight text-[var(--ci-foreground-muted)]">{label}</span>
          </div>
          <div className="metric-value-box flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-1.5">
            {busy&&n==='—'?<Skeleton className="h-5 w-6"/>:<span className="font-display text-lg font-bold tabular-nums text-accent-strong">{n}</span>}
          </div>
        </div>)}
    </div>
    <div className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-base font-semibold flex items-center gap-2 text-[var(--ci-foreground)]"><Activity size={17} className="text-accent"/>Backend Status</h2>
        <div className="flex flex-wrap items-center gap-3">
          {busy&&<span className="text-xs text-accent">Request in progress</span>}
          <span className={'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium '+toneStyle[overall].text+' '+toneStyle[overall].border}>
            <span className={'h-1.5 w-1.5 rounded-full '+toneStyle[overall].dot}/>{overallLabel}
          </span>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
        {statusItems.map(item=>{
          const Icon=item.icon; const t=toneStyle[item.tone];
          return <div key={item.label} className="flex items-center justify-between gap-3 sm:px-4 first:sm:pl-0 last:sm:pr-0">
            <div className="flex items-center gap-3 min-w-0">
              <Icon size={17} className="shrink-0 text-accent"/>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--ci-foreground)]">{item.label}</p>
                <p className="text-[11px] text-[var(--ci-foreground-muted)]">{item.caption}</p>
              </div>
            </div>
            <span className={'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium '+t.text}>
              <span className={'h-1.5 w-1.5 shrink-0 rounded-full '+t.dot}/><span className="truncate">{item.value}</span>
            </span>
          </div>;
        })}
      </div>
    </div>
    <section className="space-y-3"><div className="flex justify-between items-center"><h2 className="font-display text-lg font-semibold">Pipeline output</h2><button className={secondary} onClick={()=>onNavigate('logs')}>All runs in thread</button></div>
      <p className="text-xs text-[var(--ci-foreground-muted)]">Search → Reader → Writer → Critic. Stage-level progress and timing are not exposed by the current API; completed artifacts are shown after saving.</p>
      {busy&&!runs.length?<div className={panel+' space-y-3'} aria-busy="true"><Skeleton className="h-5 w-48"/><Skeleton className="h-12 w-full"/></div>:!runs.length?<Empty>No research run in the selected conversation.</Empty>:<div className="grid md:grid-cols-2 gap-3">{runs.map(r=><article className={panel+' space-y-3'} key={r.id}><div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{r.topic}</h3><Status value={r.status}/></div>
        <div className="grid grid-cols-2 gap-2 text-xs">{([['Search',r.search_results],['Reader',r.scraped_content],['Writer',r.report],['Critic',r.feedback]] as const).map(([label,value])=><span key={label} className="rounded border border-line bg-input px-2 py-2">{label}: {value?.trim()?'Saved':'Not available'}</span>)}</div>
        <div className="flex justify-between text-xs text-[var(--ci-foreground-muted)]"><When iso={r.created_at}/><button className="text-accent flex items-center gap-1" onClick={()=>onInspect(r.id)}>Inspect<ArrowUpRight size={13}/></button></div></article>)}</div>}
    </section>
  </div>;
}
