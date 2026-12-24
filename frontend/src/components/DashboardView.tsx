import { ArrowUpRight, MessageSquare } from 'lucide-react';
import type { Conversation, Thread, ViewId } from '../types/backend';
import { action, secondary, panel, Empty, Status, When } from './WorkspaceUi';
const HERO_BANNER = '/src/assets/images/cobalt_mesh_banner_1797687214608.jpg';
export function DashboardView({ conversations, thread, health, busy, onNavigate, onInspect }: {
  conversations: Conversation[]; thread: Thread|null; health:{api:string;db:string}; busy:boolean;
  onNavigate:(v:ViewId)=>void; onInspect:(id:string)=>void;
}) {
  const runs=thread?.runs??[];
  const reports=runs.filter(r=>r.status==='completed'&&r.report);
  return <div className="space-y-8">
    <section className="relative overflow-hidden rounded-xl border border-line bg-panel">
      <img src={HERO_BANNER} alt="" className="theme-banner-filter absolute inset-0 h-full w-full object-cover opacity-35"/>
      <div className="absolute inset-0 bg-gradient-to-r from-canvas/95 via-canvas-deep/85 to-canvas-deep/55"/>
      <div className="relative p-6 md:p-8 flex flex-wrap gap-6 justify-between items-end">
        <div className="max-w-2xl space-y-2"><p className="text-xs font-medium text-accent-soft">DeepWeaver research workspace</p>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Research, evidence and conversational intelligence</h1>
          <p className="text-sm text-[var(--ci-foreground-muted)]">Run web research, inspect saved artifacts, and ask follow-up questions about a selected report.</p></div>
        <button className={action+' inline-flex items-center gap-2'} onClick={()=>onNavigate('chat')}><MessageSquare size={16}/>Research Chat</button>
      </div>
    </section>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
      {[[conversations.length,'Saved conversations'],[thread?.messages.length??'—','Selected thread messages'],[reports.length,'Selected thread reports'],[runs.length,'Selected thread runs']].map(([n,label])=>
        <div className={panel} key={label}><div className="font-display text-3xl font-semibold text-accent">{n}</div><p className="mt-2 text-xs text-[var(--ci-foreground-muted)]">{label}</p></div>)}
    </div>
    <div className={panel+' space-y-3'}><h2 className="font-display text-lg font-semibold">Backend status</h2>
      <div className="flex flex-wrap gap-4 text-sm"><span>API: {health.api}</span><span>Database: {health.db}</span>{busy&&<span className="text-accent">Request in progress</span>}</div>
    </div>
    <section className="space-y-3"><div className="flex justify-between items-center"><h2 className="font-display text-lg font-semibold">Pipeline output</h2><button className={secondary} onClick={()=>onNavigate('logs')}>All runs in thread</button></div>
      <p className="text-xs text-[var(--ci-foreground-muted)]">Search → Reader → Writer → Critic. Stage-level progress and timing are not exposed by the current API; completed artifacts are shown after saving.</p>
      {!runs.length?<Empty>No research run in the selected conversation.</Empty>:<div className="grid md:grid-cols-2 gap-3">{runs.map(r=><article className={panel+' space-y-3'} key={r.id}><div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{r.topic}</h3><Status value={r.status}/></div>
        <div className="grid grid-cols-2 gap-2 text-xs">{([['Search',r.search_results],['Reader',r.scraped_content],['Writer',r.report],['Critic',r.feedback]] as const).map(([label,value])=><span key={label} className="rounded border border-line bg-input px-2 py-2">{label}: {value?.trim()?'Saved':'Not available'}</span>)}</div>
        <div className="flex justify-between text-xs text-[var(--ci-foreground-muted)]"><When iso={r.created_at}/><button className="text-accent flex items-center gap-1" onClick={()=>onInspect(r.id)}>Inspect<ArrowUpRight size={13}/></button></div></article>)}</div>}
    </section>
  </div>;
}
