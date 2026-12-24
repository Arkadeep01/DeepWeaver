import { Component, Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Menu, RefreshCw, LogOut, Loader2, Copy, Download, Eye, EyeOff } from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { IntroOverlay } from './components/IntroOverlay';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';

const KnowledgeBaseView = lazy(() => import('./components/KnowledgeBaseView').then(m => ({ default: m.KnowledgeBaseView })));
const ResearchChatView = lazy(() => import('./components/ResearchChatView').then(m => ({ default: m.ResearchChatView })));
const ChunkInspectorView = lazy(() => import('./components/ChunkInspectorView').then(m => ({ default: m.ChunkInspectorView })));
const RetrievalLogsView = lazy(() => import('./components/RetrievalLogsView').then(m => ({ default: m.RetrievalLogsView })));
const ViewFallback = () => <div className={panel + ' space-y-3'} aria-busy="true"><Skeleton className="h-6 w-48"/><Skeleton className="h-4 w-full"/><Skeleton className="h-24 w-full"/></div>;
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { AppearanceSwitcher } from './components/AppearanceSwitcher';
import { action, secondary, field, panel, Skeleton } from './components/WorkspaceUi';
import { RenameConversationModal, DeleteConversationModal } from './components/ConversationModals';
import { resolveThemeId, resolveAppearance, resolvedAppearance, DEFAULT_APPEARANCE, THEME_STORAGE_KEY, APPEARANCE_STORAGE_KEY, type ThemeId, type Appearance } from './utils/theme';
import { DeepWeaverApi } from './lib/apiClient';
import { useWorkspace } from './hooks/useWorkspace';
import { syncFavicon } from './utils/favicon';
import type { ViewId } from './types/backend';

class WorkspaceErrorBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<div className="p-8 text-sm">Workspace rendering failed. Reload the page and reconnect.</div>:this.props.children;}
}
const title: Record<ViewId,string> = {dashboard:'Dashboard',knowledge:'Knowledge Base',chat:'Research Chat',inspector:'Evidence Inspector',logs:'Research Runs'};

function Workspace({api,theme,onChangeTheme,appearance,onChangeAppearance,onDisconnect}:{api:DeepWeaverApi;theme:ThemeId;onChangeTheme:(t:ThemeId)=>void;appearance:Appearance;onChangeAppearance:(a:Appearance)=>void;onDisconnect:(reason?:string)=>void}){
  const w=useWorkspace(api,()=>onDisconnect('Authentication expired or access was denied. Reconnect.'));
  const [view,setView]=useState<ViewId>('dashboard');
  const [mobile,setMobile]=useState(false);
  const [intro,setIntro]=useState(()=>new URLSearchParams(location.search).get('autostart')!=='1'&&!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [scope,setScope]=useState<{thread:string;report:string}|null>(null);
  const [inspector,setInspector]=useState<{thread:string;run:string}|null>(null);
  const [renameOpen,setRenameOpen]=useState(false);
  const [deleteOpen,setDeleteOpen]=useState(false);
  const c=w.thread?.conversation??null;
  const reportId=scope?.thread===c?.id&&w.thread?.runs.some(r=>r.id===scope?.report&&r.status==='completed'&&r.report?.trim())?scope?.report??null:null;
  const inspectId=inspector?.thread===c?.id?inspector?.run??null:null;
  const disabled=w.busy||w.running||!!w.pending;
  const inspect=(id:string)=>{if(c){setInspector({thread:c.id,run:id});setView('inspector');}};
  const ask=(id:string)=>{if(c&&!disabled&&!c.is_archived){setScope({thread:c.id,report:id});setView('chat');}};
  return <div className="min-h-screen bg-canvas cobalt-grid-surface text-[var(--ci-foreground)] flex">
    {intro&&<IntroOverlay onComplete={()=>setIntro(false)}/>}
    <Sidebar activeView={view} onSelectView={setView} conversations={w.conversations} current={c} disabled={disabled}
      onSelect={id=>{setScope(null);setInspector(null);setView('chat');void w.select(id);}}
      onNew={name=>{setScope(null);setInspector(null);setView('chat');void w.create(name);}}
      onMemory={patch=>{if(c)void w.memory(c.id,patch);}} onRefresh={()=>void w.refresh()}
        mobileOpen={mobile} onCloseMobile={()=>setMobile(false)} isIntroDocking={intro} appearance={appearance} onChangeAppearance={onChangeAppearance} loading={w.busy && !c}/>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-line bg-canvas/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={()=>setMobile(true)} aria-label="Open navigation menu" className="rounded-lg border border-line p-2 lg:hidden"><Menu size={20}/></button>
          <div className="lg:hidden"><BrandLogo size="sm"/></div><div className="hidden lg:flex gap-2 text-sm"><span className="text-[#64748B]">Workspace /</span><span>{title[view]}</span></div>
        </div>
        <div className="flex items-center gap-2 shrink-0">{w.busy&&<span role="status" className="text-xs text-accent flex items-center gap-1.5"><Loader2 size={14} className="animate-spin"/><span className="hidden sm:inline">Syncing workspace…</span></span>}<div className="hidden sm:block"><ThemeSwitcher theme={theme} onChange={onChangeTheme}/></div>
          <button className={secondary} disabled={w.busy} onClick={()=>void w.refresh()} aria-label="Refresh workspace"><RefreshCw size={15}/></button>
          <button className={secondary+' flex items-center gap-1'} onClick={()=>{if(!disabled||window.confirm('Disconnect? The backend may continue a pending turn.'))onDisconnect();}}><LogOut size={14}/><span className="hidden sm:inline">Disconnect</span></button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {w.error&&<div role="alert" className="mb-4 rounded-lg border border-red-500/40 bg-panel p-4 text-sm text-red-300">{w.error}</div>}
        {c&&<div className="mb-5 rounded-xl border border-line bg-panel p-3 flex flex-wrap gap-2 items-center">
          <span className="text-xs text-[var(--ci-foreground-muted)] break-all flex-1">Selected: {c.title}{c.is_archived?' (archived)':''}</span>
          <button className={secondary} disabled={disabled} onClick={()=>setRenameOpen(true)}>Rename</button>
          <button className={secondary} disabled={disabled} onClick={()=>void w.change(c.id,{is_archived:!c.is_archived})}>{c.is_archived?'Restore':'Archive'}</button>
          <button className={secondary} disabled={disabled} onClick={()=>setDeleteOpen(true)}>Delete</button>
        </div>}
        <Suspense fallback={<ViewFallback/>}>
          {view==='dashboard'&&<DashboardView conversations={w.conversations} thread={w.thread} health={w.health} busy={w.busy} onNavigate={setView} onInspect={inspect}/>}
          {view==='knowledge'&&<KnowledgeBaseView thread={w.thread} onInspect={inspect} onAsk={ask} disabled={disabled||!!c?.is_archived}/>}
          {view==='chat'&&<ResearchChatView key={c?.id??'none'} thread={w.thread} reportId={reportId}
            onChangeScope={id=>setScope(c&&id?{thread:c.id,report:id}:null)} busy={w.busy} running={w.running} pending={!!w.pending} preview={w.preview}
            onSend={(content,stream)=>{if(c)void w.send(c.id,content,reportId,stream);}}
            onClear={()=>{if(c){setScope(null);void w.clear(c.id);}}} onExport={(format,raw)=>{if(c)void w.download(c.id,format,raw);}}
            onInspect={inspect} onRefresh={()=>void w.refresh()} onRetry={()=>void w.retryPending()}/>}
          {view==='inspector'&&<ChunkInspectorView thread={w.thread} runId={inspectId} onSelect={inspect}/>}
          {view==='logs'&&<RetrievalLogsView thread={w.thread} onInspect={inspect}/>}
        </Suspense>
      </main>
      <RenameConversationModal open={renameOpen} conversation={c} onClose={()=>setRenameOpen(false)}
        onSave={async title => {
          const err = await w.change(c?.id ?? '', { title });
          return err;
        }}/>
      <DeleteConversationModal open={deleteOpen} conversation={c} onClose={()=>setDeleteOpen(false)}
        onDelete={async () => {
          const err = c ? await w.remove(c.id) : null;
          if (!err) { setScope(null); setInspector(null); }
          return err;
        }}/>
    </div>
  </div>;
}

function Connect({onConnect,reason}:{onConnect:(token:string)=>void;reason:string}){
  const [token,setToken]=useState('');
  const [mode,setMode]=useState<'existing'|'new'>('existing');
  const [generated,setGenerated]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [copied,setCopied]=useState(false);
  const [revealed,setRevealed]=useState(false);
  const [ack,setAck]=useState(false);
  const copy=async()=>{if(!generated)return;try{await navigator.clipboard.writeText(generated);setCopied(true);setTimeout(()=>setCopied(false),1200);}catch{setError('Could not copy token. Copy it manually.');}};
  const download=()=>{if(!generated)return;const a=document.createElement('a');const url=URL.createObjectURL(new Blob([generated+'\n'],{type:'text/plain;charset=utf-8'}));a.href=url;a.download='deepweaver-access-token.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const generate=async()=>{
    if(busy||generated)return; setBusy(true); setError(''); setCopied(false);
    try{
      const res=await new DeepWeaverApi('').generateToken();
      if(!res?.access_token) throw new Error('Token generation failed.');
      setGenerated(res.access_token); setRevealed(false); setAck(false);
    }catch(e){ setError(e instanceof Error?e.message:'Token generation failed.'); }
    finally{ setBusy(false); }
  };
  return <div className="min-h-screen bg-canvas cobalt-grid-surface flex items-center justify-center p-6 text-[var(--ci-foreground)]">
    <div className={panel+' max-w-xl w-full space-y-5'}>
      <BrandLogo size="sm"/><h1 className="font-display text-xl font-semibold">Access DeepWeaver</h1>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={mode==='existing'?action:secondary} onClick={()=>setMode('existing')}>Existing User</button>
        <button type="button" className={mode==='new'?action:secondary} onClick={()=>setMode('new')}>New User</button>
      </div>
      {reason&&<p role="alert" className="text-sm text-red-300">{reason}</p>}
      {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
      {mode==='existing'?<form className="space-y-4" onSubmit={e=>{e.preventDefault();if(token.trim()){onConnect(token.trim());setToken('');}}}>
        <p className="text-sm text-[var(--ci-foreground-muted)]">Enter your previously generated bearer token to access your existing research workspace.</p>
        <label className="block text-xs">API access token<input type="password" required autoComplete="off" value={token} onChange={e=>setToken(e.target.value)} className={field+' mt-2 w-full'}/></label>
        <p className="text-xs text-[var(--ci-foreground-muted)]">The token is held in memory only; reconnect after reload.</p>
        <button type="submit" className={action+' w-full'}>Access Workspace</button>
      </form>:<div className="space-y-4">
        <p className="text-sm text-[var(--ci-foreground-muted)]">Generate a unique token to create a personal research workspace. No email, password, or registration is required.</p>
        {!generated?<button type="button" className={action+' w-full'} disabled={busy} onClick={()=>void generate()}>{busy?<span className="inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin"/>Generating...</span>:'Generate My Access Token'}</button>
        :<div className="space-y-4">
          <div className="rounded-lg border border-line bg-canvas p-4 space-y-3">
            <p className="text-sm font-medium text-emerald-300">Your Access Token Is Ready</p>
            <label className="block text-xs">Your access token
              <div className="mt-2 flex gap-2">
                <input readOnly autoComplete="off" value={revealed?generated:'•'.repeat(Math.min(generated.length,32))} className={field+' w-full font-mono text-xs'}/>
                <button type="button" className={secondary} aria-label={revealed?'Hide token':'Show token'} onClick={()=>setRevealed(v=>!v)}>{revealed?<EyeOff size={14}/>:<Eye size={14}/>}</button>
              </div>
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary+' flex items-center gap-1'} onClick={()=>void copy()}><Copy size={14}/>{copied?'Copied':'Copy Token'}</button>
              <button type="button" className={secondary+' flex items-center gap-1'} onClick={download}><Download size={14}/>Download Access Token</button>
            </div>
          </div>
          <p role="alert" className="text-xs text-amber-300">Your access token is the only credential required to access your research workspace. Save it somewhere secure. If you lose this token, your workspace cannot be recovered. Anyone with this token can access your workspace.</p>
          <label className="flex items-start gap-2 text-xs text-[var(--ci-foreground-muted)]"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)} className="mt-0.5"/> <span>I have saved this access token in a secure place.</span></label>
          <button type="button" className={action+' w-full'} disabled={!ack} onClick={()=>onConnect(generated)}>Continue to Workspace</button>
        </div>}
      </div>}
    </div>
  </div>;
}
export default function App(){
  const [token,setToken]=useState('');
  const [reason,setReason]=useState('');
  const [theme,setTheme]=useState<ThemeId>(()=>{try{return resolveThemeId(localStorage.getItem(THEME_STORAGE_KEY));}catch{return 'blue';}});
  const [appearance,setAppearance]=useState<Appearance>(()=>{try{return resolveAppearance(localStorage.getItem(APPEARANCE_STORAGE_KEY));}catch{return DEFAULT_APPEARANCE;}});
  const api=useMemo(()=>new DeepWeaverApi(token),[token]);
  useEffect(()=>{
    document.documentElement.setAttribute('data-theme',theme);
    document.documentElement.setAttribute('data-appearance',resolvedAppearance(appearance));
    syncFavicon();
    try{localStorage.setItem(THEME_STORAGE_KEY,theme);}catch{}
    try{localStorage.setItem(APPEARANCE_STORAGE_KEY,appearance);}catch{}
    if(appearance === 'system'){
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = ()=>{ document.documentElement.setAttribute('data-appearance', resolvedAppearance(appearance)); };
      mq.addEventListener('change', handler);
      return ()=> mq.removeEventListener('change', handler);
    }
  },[theme,appearance]);
  return <WorkspaceErrorBoundary>{token?<Workspace api={api} theme={theme} onChangeTheme={setTheme} appearance={appearance} onChangeAppearance={setAppearance} onDisconnect={why=>{setToken('');setReason(why??'');}}/>:
    <Connect reason={reason} onConnect={value=>{setReason('');setToken(value);}}/>}</WorkspaceErrorBoundary>;
}
