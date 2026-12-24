import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { Conversation, Message, ResearchRun, TurnRequest } from '../src/types/backend';
const now=()=>new Date().toISOString();

async function mockBackend(page:Page){
 const conversations:Conversation[]=[]; const messages:Message[]=[]; const runs:ResearchRun[]=[];
 const seen:TurnRequest[]=[]; let failStream=false;
 const pathCalls:string[]=[];
 await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
  pathCalls.push(method+' '+path);
  const reply=(body:unknown,status=200)=>route.fulfill({status,json:body});
  if(path==='/api/health')return reply({status:'ok',service:'deepweaver'});
  if(req.headers()['authorization']!=='Bearer test-fixture')return reply({detail:'Authentication required'},401);
  if(path==='/api/health/db')return reply({status:'ok',database:'turso'});
  if(path==='/api/conversations'){
   if(method==='POST'){const c:Conversation={id:randomUUID(),title:req.postDataJSON().title,scope:{},memory_enabled:true,memory_window:10,memory_scope:'thread',summarize_history:false,is_archived:false,created_at:now(),updated_at:now()};conversations.push(c);return reply(c,201);}
   const items=conversations.filter(c=>c.is_archived===(url.searchParams.get('archived')==='true'));
   return reply({items,total:items.length,limit:100,offset:0});
  }
  const parts=path.split('/').filter(Boolean),cid=parts[2],c=conversations.find(x=>x.id===cid);
  if(!c)return reply({detail:'Not found'},404);
  const scoped=messages.filter(m=>m.conversation_id===cid);
  if(parts.length===3){
   if(method==='PATCH'){Object.assign(c,req.postDataJSON());return reply(c);}
   if(method==='DELETE'){conversations.splice(conversations.indexOf(c),1);return route.fulfill({status:204});}
   return reply(c);
  }
  if(parts[3]==='memory'){Object.assign(c,req.postDataJSON());return reply(c);}
  if(parts[3]==='export')return route.fulfill({status:200,headers:{'content-disposition':'attachment; filename="Fixture.'+url.searchParams.get('format')+'"','content-type':'application/octet-stream'},body:'export fixture'});
  if(parts[3]==='research-runs')return reply(runs.find(r=>r.id===parts[4])??null);
  if(parts[3]==='messages'){
   if(parts[5]==='research-runs')return reply(runs.filter(r=>r.message_id===parts[4]));
   if(method==='GET')return parts[4]?reply(scoped.find(m=>m.id===parts[4])??null):reply({items:scoped,total:scoped.length,limit:100,offset:0});
   if(method==='DELETE'){for(const m of scoped){messages.splice(messages.indexOf(m),1);for(const r of runs.filter(r=>r.message_id===m.id))runs.splice(runs.indexOf(r),1);}return route.fulfill({status:204});}
   const body=req.postDataJSON() as TurnRequest;seen.push(body);
   if(body.mode==='qa'&&!runs.some(r=>r.id===body.research_run_id&&scoped.some(m=>m.id===r.message_id)))return reply({detail:'Not found'},404);
   const existing=scoped.filter(m=>m.request_id===body.request_id);
   const stream=parts[4]==='stream'; const start='event: start\ndata: {}\n\n';
   let user=existing.find(m=>m.role==='user'),assistant=existing.find(m=>m.role==='assistant');
   let run:ResearchRun|null=null;
   if(!user||!assistant){
    const base={conversation_id:cid,request_id:body.request_id,created_at:now(),updated_at:now(),status:'completed' as const};
    user={...base,id:randomUUID(),role:'user',content:body.content,metadata:{},sequence:scoped.length+1};
    assistant={...base,id:randomUUID(),role:'assistant',content:body.mode==='research'?'# Saved report\nEvidence from backend.':'Scoped backend answer',metadata:body.mode==='qa'?{research_run_id:body.research_run_id}:{},sequence:scoped.length+2};
    if(body.mode==='research'){run={id:randomUUID(),message_id:assistant.id,topic:body.content,search_results:'Real search artifact',scraped_content:'Real reader artifact',report:assistant.content,feedback:'Real critic artifact',status:'completed',created_at:now(),completed_at:now()};runs.push(run);}
    if(stream&&failStream){assistant.status='failed';assistant.content='Partial backend answer';}
    messages.push(user,assistant);
   }
   const result={user_message:user,assistant_message:assistant,created:existing.length===0,research_run:run};
   if(stream)return route.fulfill({status:200,contentType:'text/event-stream',body: start+(failStream?'event: delta\ndata: {"text":"Partial"}\n\nevent: error\ndata: {"status":502}\n\n':'event: delta\ndata: {"text":"Scoped"}\n\nevent: done\ndata: '+JSON.stringify(result)+'\n\n')});
   return reply(result,201);
  }
  return reply({detail:'Unhandled path'},404);
 });
 return {seen,pathCalls,conversations,messages,runs,fail:()=>{failStream=true;}};
}
async function connect(page:Page){
 await page.goto('/?autostart=1');await page.getByLabel('API access token').fill('test-fixture');await page.getByRole('button',{name:/Access Workspace|Connect/i}).click();
  await expect(page.getByText('All systems operational')).toBeVisible();
}
async function newResearch(page:Page){
 await page.getByRole('button',{name:'New conversation',exact:true}).click();
 await expect(page.getByLabel('Your question')).toBeEnabled();
 await page.getByLabel('Your question').fill('Research topic');
 await page.getByRole('button',{name:'Send',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Saved report'})).toBeVisible();
 await expect(page.getByLabel('Your question')).toBeEnabled();
}
test('wire CRUD, memory, real saved report, artifacts, scoped SSE and batch, exports and reload',async({page})=>{
 const f=await mockBackend(page);
 await connect(page);
 await expect(page.getByText('No saved conversations.')).toBeVisible();
 await newResearch(page);
 expect(f.seen[0]).toMatchObject({mode:'research',research_run_id:null,content:'Research topic'});
 expect(f.runs).toHaveLength(1);
  await page.getByRole('button',{name:'Rename',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Rename conversation'})).toBeVisible();
  await expect(page.getByRole('dialog',{name:'Rename conversation'}).getByRole('textbox')).toHaveValue('New conversation');
  await page.getByRole('dialog',{name:'Rename conversation'}).getByRole('textbox').fill('Renamed thread');
  await page.getByRole('dialog',{name:'Rename conversation'}).getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('button',{name:'Renamed thread',exact:true})).toBeVisible();
 await page.getByLabel('Enable memory').click();await expect(page.getByLabel('Enable memory')).not.toBeChecked();await expect.poll(()=>f.conversations[0].memory_enabled).toBe(false);
 await page.getByLabel('Message window').fill('12');await page.getByLabel('Message window').press('Tab');await expect.poll(()=>f.conversations[0].memory_window).toBe(12);
 await page.getByRole('button',{name:'Knowledge Base',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Research topic'})).toBeVisible();
 await page.getByRole('button',{name:'View artifacts'}).click();
 await page.getByText('Search results',{exact:true}).click();await expect(page.getByText('Real search artifact')).toBeVisible();
 await page.getByText('Critic feedback',{exact:true}).click();await expect(page.getByText('Real critic artifact')).toBeVisible();
 await page.getByRole('button',{name:'Knowledge Base',exact:true}).click();await page.getByRole('button',{name:'Ask this report'}).click();
 await expect(page.getByLabel('Research mode')).toHaveValue(f.runs[0].id);
 await page.getByLabel('Your question').fill('Scoped question');await page.getByRole('button',{name:'Send',exact:true}).click();
 await expect(page.getByText('Scoped backend answer',{exact:true})).toBeVisible();
 expect(f.seen[1]).toMatchObject({mode:'qa',research_run_id:f.runs[0].id});expect(f.runs).toHaveLength(1);
 await page.getByLabel('Stream Q&A').uncheck();await page.getByLabel('Your question').fill('Batch question');await page.getByRole('button',{name:'Send',exact:true}).click();
 await expect(page.getByText('Scoped backend answer',{exact:true})).toHaveCount(2);
 for(const format of ['md','txt','docx']){
  await page.getByLabel('Export format').selectOption(format);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Export',exact:true}).click()]);
  expect(download.suggestedFilename()).toBe('Fixture.'+format);
 }
 await connect(page);await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'Research Chat',exact:true}).click();
 await expect(page.getByText('Scoped backend answer',{exact:true})).toHaveCount(2);await expect(page.getByLabel('Enable memory')).not.toBeChecked();
 expect(await page.evaluate(()=>localStorage.getItem('cobalt_index_workspace_v2'))).toBeNull();
 await page.getByRole('button',{name:'Archive',exact:true}).click();await expect(page.getByRole('button',{name:'Restore',exact:true})).toBeVisible();await page.getByRole('button',{name:'Restore',exact:true}).click();
 await expect(page.getByLabel('Your question')).toBeEnabled();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Clear history'}).click();await expect(page.getByText('Ask a research question to generate your first report.')).toBeVisible();expect(f.runs).toHaveLength(0);
  await page.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Delete conversation?'})).toBeVisible();
  await page.getByRole('dialog',{name:'Delete conversation?'}).getByRole('button',{name:'Delete',exact:true}).click();
  await expect(page.getByText('No saved conversations.')).toBeVisible();expect(f.conversations).toHaveLength(0);
});
test('stream error shows persisted failed partial, no fabricated report; auth failure removes workspace',async({page})=>{
 const f=await mockBackend(page);await connect(page);await newResearch(page);f.fail();
 await page.getByLabel('Research mode').selectOption(f.runs[0].id);
 await page.getByLabel('Your question').fill('Fail');await page.getByRole('button',{name:'Send',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('could not complete');
 await expect(page.getByText('Partial backend answer',{exact:true})).toBeVisible();
 await expect(page.getByText('failed',{exact:true})).toBeVisible();expect(f.runs).toHaveLength(1);
 await page.getByRole('button',{name:'Disconnect'}).click();await expect(page.getByLabel('API access token')).toBeVisible();
 await page.getByLabel('API access token').fill('bad-token');await page.getByRole('button',{name:'Connect',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Authentication');
 await expect(page.getByText('Partial backend answer',{exact:true})).toHaveCount(0);
});
