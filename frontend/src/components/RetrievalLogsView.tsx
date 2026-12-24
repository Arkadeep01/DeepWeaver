import type { Thread } from '../types/backend';
import { panel, Empty, SectionTitle, Status, When, secondary } from './WorkspaceUi';
export function RetrievalLogsView({thread,onInspect}:{thread:Thread|null;onInspect:(id:string)=>void}){
  return <div className="space-y-6"><SectionTitle title="Research runs and message history">Persisted run status, message sequence and timestamps for the selected conversation. No fabricated per-stage latency or ranking scores.</SectionTitle>
    {!thread?<Empty>Select a conversation.</Empty>:<>
      <section className="space-y-3"><h2 className="text-lg font-display">Research runs ({thread.runs.length})</h2>{!thread.runs.length&&<Empty>No research runs saved.</Empty>}
        {thread.runs.map(r=><article key={r.id} className={panel+' space-y-3'}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{r.topic}</h3><Status value={r.status}/></div><p className="text-xs text-[var(--ci-foreground-muted)] break-all">Run: {r.id} · Message: {r.message_id}</p>
          <div className="flex flex-wrap gap-4 text-xs text-[var(--ci-foreground-muted)]"><span>Created: <When iso={r.created_at}/></span><span>Completed: <When iso={r.completed_at}/></span></div><button className={secondary} onClick={()=>onInspect(r.id)}>Inspect saved artifacts</button></article>)}
      </section>
      <section className="space-y-2"><h2 className="text-lg font-display">Message history ({thread.messages.length})</h2>{thread.messages.map(m=><details key={m.id} className={panel}><summary className="cursor-pointer flex flex-wrap justify-between gap-2"><span>#{m.sequence} · {m.role}</span><Status value={m.status}/></summary>
        <div className="mt-3 text-xs text-[var(--ci-foreground-muted)] space-y-2 break-all"><p>Message: {m.id}</p><p>Request: {m.request_id}</p><p>Updated: <When iso={m.updated_at}/></p><pre className="whitespace-pre-wrap break-words">{JSON.stringify(m.metadata,null,2)}</pre></div></details>)}</section>
    </>}
  </div>;
}
