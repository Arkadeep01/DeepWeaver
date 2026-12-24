import { useState } from 'react';
import { Brain, Database, FileSearch, LayoutGrid, MessageSquare, Plus, ScrollText, X, Archive, RefreshCw } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { AppearanceSwitcher } from './AppearanceSwitcher';
import type { Conversation, MemoryUpdate, ViewId } from '../types/backend';
import type { Appearance } from '../utils/theme';
import { action, field, secondary, Skeleton } from './WorkspaceUi';

interface Props {
  activeView: ViewId; onSelectView: (v: ViewId) => void; conversations: Conversation[];
  current: Conversation | null; disabled: boolean; onSelect: (id: string) => void;
  onNew: (title: string) => void; onMemory: (patch: MemoryUpdate) => void; onRefresh: () => void;
  mobileOpen: boolean; onCloseMobile: () => void; isIntroDocking: boolean; appearance: Appearance; onChangeAppearance: (a:Appearance)=>void; loading: boolean;
}
const NAV = [{id:'dashboard',label:'Dashboard',icon:LayoutGrid},{id:'knowledge',label:'Knowledge Base',icon:Database},
  {id:'chat',label:'Research Chat',icon:MessageSquare},{id:'inspector',label:'Evidence Inspector',icon:FileSearch},
  {id:'logs',label:'Research Runs',icon:ScrollText}] as const;

export function Sidebar(p: Props) {
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const c=p.current;
  const body = (
    <div className="flex h-full flex-col bg-sidebar border-r border-line">
      <div className="flex h-16 items-center justify-between px-5 border-b border-line shrink-0">
        <button onClick={()=>{p.onSelectView('dashboard');p.onCloseMobile()}} aria-label="DeepWeaver home" data-brand-anchor="true" style={{opacity:p.isIntroDocking?0:1}}><BrandLogo size="sm"/></button>
        <button onClick={p.onCloseMobile} aria-label="Close navigation" className="lg:hidden text-[var(--ci-foreground-muted)]"><X size={20}/></button>
      </div>
      <nav aria-label="Workspace navigation" className="px-3 py-4 border-b border-line space-y-1">
        {NAV.map(({id,label,icon:Icon})=><button key={id} aria-current={p.activeView===id?'page':undefined}
          onClick={()=>{p.onSelectView(id);p.onCloseMobile()}}
          className={'flex w-full gap-2.5 items-center rounded-lg px-3 py-2.5 text-sm '+(p.activeView===id?'bg-primary/20 text-[var(--ci-foreground)] ring-1 ring-inset ring-accent/40':'text-[var(--ci-foreground-muted)] hover:bg-panel-elevated')}>
          <Icon size={16}/>{label}</button>)}
      </nav>
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-xs font-semibold text-[var(--ci-foreground-muted)]"><Brain size={15}/>Conversation memory</h2>
          {c?<div className="rounded-lg border border-line bg-panel p-3 space-y-3 text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={c.memory_enabled} disabled={p.disabled} onChange={e=>p.onMemory({memory_enabled:e.target.checked})}/> Enable memory</label>
            <label className="block">Message window
              <input key={c.id+'-'+c.memory_window} type="number" min="1" max="100" defaultValue={c.memory_window??''} placeholder="Default"
                disabled={p.disabled} className={field+' mt-1 w-full'} onBlur={e=>{
                  const n=e.target.value===''?null:Number(e.target.value);
                  if(n===null || (Number.isInteger(n)&&n>=1&&n<=100)){if(n!==c.memory_window)p.onMemory({memory_window:n});}
                  else e.target.value=String(c.memory_window??'');
                }}/></label>
            <p className="text-[var(--ci-foreground-muted)]">Scope: {c.memory_scope}. Saved history is managed by the backend.</p>
          </div>:p.loading?<div className="space-y-2" aria-busy="true"><Skeleton className="h-5 w-full"/><Skeleton className="h-5 w-3/4"/></div>:<p className="text-xs text-[var(--ci-foreground-muted-soft)]">Select a conversation.</p>}
        </section>
        <section className="space-y-2">
          <div className="flex items-center justify-between"><h2 className="text-xs font-semibold text-[var(--ci-foreground-muted)]">Conversations</h2><button aria-label="Refresh history" onClick={p.onRefresh} disabled={p.disabled} className="text-accent disabled:opacity-40"><RefreshCw size={15}/></button></div>
          <button disabled={p.disabled} onClick={()=>{p.onNew('New conversation');p.onCloseMobile()}} className={action+' flex w-full items-center justify-center gap-2'}><Plus size={15}/>New conversation</button>
          <input aria-label="Search conversations" value={search} onChange={e=>setSearch(e.target.value)} className={field+' w-full'} placeholder="Search conversations"/>
          <label className="flex items-center gap-2 text-xs text-[var(--ci-foreground-muted)]"><Archive size={13}/><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> Show archived</label>
          {p.conversations.filter(x=>x.is_archived===showArchived && x.title.toLowerCase().includes(search.toLowerCase())).map(x=>
            <button key={x.id} disabled={p.disabled} onClick={()=>{p.onSelect(x.id);p.onCloseMobile()}} className={secondary+' w-full truncate text-left '+(c?.id===x.id?'ring-1 ring-accent/50':'')}>{x.title}</button>)}
          {p.loading&&<div className="space-y-2" aria-busy="true"><Skeleton className="h-9 w-full"/><Skeleton className="h-9 w-full"/></div>}
          {!p.loading&&!p.conversations.length&&<p className="text-xs text-[var(--ci-foreground-muted-soft)]">No saved conversations.</p>}
        </section>
      </div>
      <div className="border-t border-line p-4"><AppearanceSwitcher appearance={p.appearance} onChange={p.onChangeAppearance}/></div>
    </div>
  );
  return <><aside className="hidden lg:flex lg:w-[268px] lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">{body}</aside>
    {p.mobileOpen&&<div className="fixed inset-0 z-40 flex lg:hidden"><button aria-label="Close navigation" onClick={p.onCloseMobile} className="fixed inset-0 bg-canvas/80 backdrop-blur-sm"/><aside className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col">{body}</aside></div>}</>;
}
