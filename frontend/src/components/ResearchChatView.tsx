import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Send, Trash2, Zap } from 'lucide-react';
import type { Thread, ExportFormat } from '../types/backend';
import { action, secondary, field, panel, Empty, SectionTitle, Markdown, Status, When, Skeleton } from './WorkspaceUi';
interface Props {
  thread:Thread|null; reportId:string|null; onChangeScope:(id:string|null)=>void; busy:boolean; running:boolean;
  pending:boolean; preview:string; onSend:(content:string,stream:boolean)=>void; onClear:()=>void;
  onExport:(format:ExportFormat,raw:boolean)=>void; onInspect:(id:string)=>void; onRefresh:()=>void; onRetry:()=>void;
}
export function ResearchChatView(p:Props){
  const [draft,setDraft]=useState('');
  const [stream,setStream]=useState(true);
  const [format,setFormat]=useState<ExportFormat>('md');
  const [includeRaw,setIncludeRaw]=useState(false);
  const end=useRef<HTMLDivElement>(null);
  const thread=p.thread;
  const scope=thread?.runs.find(r=>r.id===p.reportId && r.status==='completed'&&r.report?.trim());
  const locked=p.busy||p.running||p.pending||!!thread?.conversation.is_archived;
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[thread?.messages.length,p.preview]);
  const submit=()=>{const content=draft.trim();if(!content||locked||!thread)return;p.onSend(content,stream);setDraft('');};
  return <div className="space-y-5">
    <SectionTitle title="Research chat">{thread?.conversation.title??'Create or select a conversation to start.'}</SectionTitle>
    {!thread?(p.busy?<div className={panel+' space-y-3'} aria-busy="true"><Skeleton className="h-5 w-48"/><Skeleton className="h-12 w-full"/><Skeleton className="h-24 w-full"/></div>:<Empty>Use New conversation in the sidebar to begin.</Empty>):<>
      <div className={panel+' flex flex-wrap gap-3 items-end'}>
        <label className="flex-1 min-w-[200px] text-xs text-[var(--ci-foreground-muted)]">Research mode<select aria-label="Research mode" className={field+' block w-full mt-1'} disabled={locked} value={scope?.id??''} onChange={e=>p.onChangeScope(e.target.value||null)}>
          <option value="">Full research (batch)</option>{thread.runs.filter(r=>r.status==='completed'&&r.report?.trim()).map(r=><option key={r.id} value={r.id}>Q&A · {r.topic}</option>)}</select></label>
        {scope&&<label className="flex items-center gap-2 text-xs"><Zap size={15}/><input type="checkbox" checked={stream} disabled={locked} onChange={e=>setStream(e.target.checked)}/>Stream Q&A</label>}
        <label className="text-xs">Export<select aria-label="Export format" value={format} onChange={e=>setFormat(e.target.value as ExportFormat)} className={field+' block mt-1'}><option value="md">Markdown</option><option value="txt">Text</option><option value="docx">Word</option></select></label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={includeRaw} onChange={e=>setIncludeRaw(e.target.checked)}/>Raw sources</label>
        <button className={secondary+' inline-flex gap-2'} disabled={p.busy} onClick={()=>p.onExport(format,includeRaw)}><Download size={14}/>Export</button>
        <button className={secondary+' inline-flex gap-2'} disabled={locked} onClick={()=>{if(window.confirm('Clear all saved messages and research runs in this conversation?'))p.onClear()}}><Trash2 size={14}/>Clear history</button>
      </div>
      {thread.conversation.is_archived&&<p className="text-sm text-[var(--ci-foreground-muted)]">Archived conversation. Restore it before sending messages.</p>}
      <div className="space-y-4">
        {!thread.messages.length&&!p.busy&&<Empty>Ask a research question to generate your first report.</Empty>}
        {thread.messages.map(m=>{
          const run=thread.runs.find(r=>r.message_id===m.id);
          const scopedRun=typeof m.metadata.research_run_id==='string'?thread.runs.find(r=>r.id===m.metadata.research_run_id):undefined;
          return <article className={panel+' '+(m.role==='user'?'ml-auto max-w-[85%] bg-panel-elevated':'')} key={m.id}>
            <header className="flex flex-wrap items-center gap-3 mb-3"><span className="font-semibold text-sm">{m.role==='user'?'You':'DeepWeaver'}</span><Status value={m.status}/><span className="text-xs text-[var(--ci-foreground-muted)]"><When iso={m.created_at}/></span></header>
            {scopedRun&&!run&&<p className="mb-3 text-xs text-accent-soft">Scoped to: {scopedRun.topic}</p>}
            <Markdown content={m.content||'(No saved content)'}/>
            {run&&<button className={secondary+' mt-4'} onClick={()=>p.onInspect(run.id)}>View research artifacts</button>}
          </article>;
        })}
        {p.preview&&<article className={panel}><div className="text-xs text-accent mb-3">Streaming preview · not yet confirmed saved</div><Markdown content={p.preview}/></article>}
        {p.busy&&p.pending&&<div role="status" className="flex gap-2 text-sm text-accent"><Loader2 className="animate-spin" size={17}/>Waiting for backend response…</div>}
        {(p.running||p.pending)&&!p.busy&&<div className={panel+' space-y-3 text-sm'}><p>Outstanding server turn. Refresh persisted history before sending a different request. A connection interruption does not cancel backend work.</p><div className="flex gap-2"><button className={secondary} onClick={p.onRefresh}>Refresh history</button>{p.pending&&!p.running&&<button className={secondary} onClick={p.onRetry}>Recheck / retry same request ID</button>}</div></div>}
        <div ref={end}/>
      </div>
      <form className={panel+' space-y-3'} onSubmit={e=>{e.preventDefault();submit();}}>
        <label htmlFor="query" className="text-xs font-medium">Your question</label>
        <textarea id="query" value={draft} disabled={locked} onChange={e=>setDraft(e.target.value)} maxLength={20000} rows={4}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}
          placeholder={scope?'Ask about the selected report…':'Enter a research topic…'} className={field+' w-full resize-y'}/>
        <div className="flex justify-between items-center"><span className="text-xs text-[var(--ci-foreground-muted)]">{scope?'Report-scoped Q&A':'Full research · persisted report'}</span><button type="submit" disabled={locked||!draft.trim()} className={action+' flex items-center gap-2'}><Send size={14}/>Send</button></div>
      </form>
    </>}
  </div>;
}
