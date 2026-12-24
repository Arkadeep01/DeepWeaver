import { FileText, MessageSquare, FileSearch } from 'lucide-react';
import type { Thread } from '../types/backend';
import { action, secondary, panel, Empty, SectionTitle, Status, When } from './WorkspaceUi';
export function KnowledgeBaseView({thread,onInspect,onAsk,disabled}:{thread:Thread|null;onInspect:(id:string)=>void;onAsk:(id:string)=>void;disabled:boolean}){
  const reports=thread?.runs.filter(r=>r.status==='completed'&&r.report?.trim())??[];
  return <div className="space-y-6"><SectionTitle title="Knowledge base">Saved research reports in {thread?.conversation.title??'the selected conversation'}. Switch conversations in the sidebar to browse their reports.</SectionTitle>
    <p className="text-xs text-[var(--ci-foreground-muted)] rounded-lg border border-line bg-panel p-3">Local document upload, vector indexing and arbitrary text ingestion are not exposed by this backend.</p>
    {!reports.length?<Empty>No completed reports yet. Run research in Research Chat to populate this library.</Empty>:
      <div className="grid gap-4 md:grid-cols-2">{reports.map(r=><article key={r.id} className={panel+' space-y-4'}>
        <div className="flex gap-3 items-start"><FileText className="text-accent shrink-0"/><div className="min-w-0 flex-1"><h2 className="font-display font-semibold break-words">{r.topic}</h2><p className="text-xs text-[var(--ci-foreground-muted)] mt-1"><When iso={r.completed_at}/></p></div><Status value={r.status}/></div>
        <p className="text-xs leading-relaxed text-[var(--ci-foreground-muted)] line-clamp-4">{r.report?.slice(0,400)}</p>
        <div className="flex gap-2 flex-wrap"><button className={secondary+' inline-flex items-center gap-2'} onClick={()=>onInspect(r.id)}><FileSearch size={14}/>View artifacts</button><button disabled={disabled} className={action+' inline-flex items-center gap-2'} onClick={()=>onAsk(r.id)}><MessageSquare size={14}/>Ask this report</button></div>
      </article>)}</div>}
  </div>;
}
