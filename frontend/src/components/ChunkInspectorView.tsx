import type { Thread } from '../types/backend';
import { Empty, SectionTitle, panel, field, Markdown, Status, CriticScore, When } from './WorkspaceUi';
export function ChunkInspectorView({thread,runId,onSelect}:{thread:Thread|null;runId:string|null;onSelect:(id:string)=>void}){
  const runs=thread?.runs??[];
  const run=runs.find(r=>r.id===runId)??runs[0];
  return <div className="space-y-5"><SectionTitle title="Evidence inspector">Inspect the saved search, scraped source content, research report and critic feedback. Vector scores and chunk telemetry are not exposed.</SectionTitle>
    {!run?<Empty>No saved research run in this conversation.</Empty>:<>
      <label className="block text-sm">Research run<select className={field+' mt-2 w-full'} value={run.id} onChange={e=>onSelect(e.target.value)}>{runs.map(r=><option key={r.id} value={r.id}>{r.topic} · {r.status}</option>)}</select></label>
      <div className={panel+' space-y-2'}><div className="flex flex-wrap items-center gap-3"><h2 className="font-display text-lg font-semibold">{run.topic}</h2><Status value={run.status}/></div><p className="text-xs text-[var(--ci-foreground-muted)] break-all">Run ID: {run.id} · <When iso={run.created_at}/></p></div>
      {([['Search results',run.search_results,false],['Scraped source content',run.scraped_content,false],['Research report',run.report,true],['Critic feedback',run.feedback,true]] as const).map(([title,content,md])=><details key={title} open={title==='Research report'} className={panel}><summary className="cursor-pointer font-semibold">{title}</summary>
        <div className="mt-4">{title==='Critic feedback'&&<CriticScore content={content}/>}{content?.trim()?(md?<Markdown content={content}/>:<pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--ci-foreground-subtle)]">{content}</pre>):<p className="text-sm text-[var(--ci-foreground-muted)]">No saved artifact returned.</p>}</div></details>)}
    </>}
  </div>;
}
