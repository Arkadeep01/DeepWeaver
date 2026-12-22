import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, DeepWeaverApi, collectPages } from '../src/lib/apiClient.ts';
import { consumeTurnStream } from '../src/lib/sseClient.ts';
import type { TurnRequest } from '../src/types/backend.ts';
const cid='c1', mid='m1', rid='r1', key='request-1';
const research: TurnRequest={content:'Investigate RAG',request_id:key,mode:'research',research_run_id:null};
const qa:TurnRequest={content:'Question',request_id:key,mode:'qa',research_run_id:rid};
const turn={user_message:{id:'u',conversation_id:cid,request_id:key},assistant_message:{id:mid,conversation_id:cid,request_id:key,status:'completed'},created:true,research_run:null};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
function makeStream(chunks:string[]){return new ReadableStream<Uint8Array>({start(c){for(const x of chunks)c.enqueue(new TextEncoder().encode(x));c.close();}});}
const done='event: done\ndata: '+JSON.stringify(turn)+'\n\n';

test('API health is public; protected calls carry bearer, no-store and no redirects',async()=>{
 const paths:string[]=[];
 const api=new DeepWeaverApi('test-token',async (input,opts)=>{
   paths.push(String(input)); const headers=new Headers(opts?.headers);
   assert.equal(headers.get('Authorization'),String(input)==='/api/health'?null:'Bearer test-token');
   assert.equal(opts?.cache,'no-store');assert.equal(opts?.redirect,'error');assert.equal(opts?.credentials,'omit');
   return json({status:'ok'});
 });
 await api.health();await api.databaseHealth();assert.deepEqual(paths,['/api/health','/api/health/db']);
});
test('conversation CRUD, memory, message history and artifact path contracts',async()=>{
 const seen:Array<[string,string,unknown]>=[];
 const api=new DeepWeaverApi('fixture',async(input,opts)=>{
   const path=String(input); const method=opts?.method??'GET';
   seen.push([method,path,opts?.body?JSON.parse(String(opts.body)):null]);
   if(method==='DELETE')return new Response(null,{status:204});
   if(path.includes('?limit='))return json({items:[],offset:0,limit:100,total:0});
   return json(path.endsWith('/research-runs')?[]:{id:cid});
 });
 await api.list(false);await api.list(true);await api.create('Title');await api.get(cid);await api.update(cid,{title:'Renamed'});
 await api.memory(cid,{memory_enabled:false,memory_window:12});await api.messages(cid);await api.message(cid,mid);await api.runs(cid,mid);await api.run(cid,rid);await api.clear(cid);await api.remove(cid);
 assert.deepEqual(seen,[
 ['GET','/api/conversations?limit=100&offset=0&archived=false',null],['GET','/api/conversations?limit=100&offset=0&archived=true',null],
 ['POST','/api/conversations',{title:'Title'}],['GET','/api/conversations/c1',null],['PATCH','/api/conversations/c1',{title:'Renamed'}],
 ['PATCH','/api/conversations/c1/memory',{memory_enabled:false,memory_window:12}],['GET','/api/conversations/c1/messages?limit=100&offset=0',null],
 ['GET','/api/conversations/c1/messages/m1',null],['GET','/api/conversations/c1/messages/m1/research-runs',null],['GET','/api/conversations/c1/research-runs/r1',null],
 ['DELETE','/api/conversations/c1/messages',null],['DELETE','/api/conversations/c1',null]]);
});
test('pagination collects beyond first page, deduplicates and fails on stalled page',async()=>{
 let offsets:number[]=[];
 const items=await collectPages(async offset=>{offsets.push(offset);return {items:offset===0?[{id:'a'},{id:'b'}]:[{id:'c'}],total:3,limit:2,offset};});
 assert.deepEqual(items.map(i=>i.id),['a','b','c']);assert.deepEqual(offsets,[0,2]);
 await assert.rejects(()=>collectPages(async offset=>({items:[],total:1,limit:2,offset})),/Pagination changed/);
});
test('research and batch Q&A exact payload; same request ID remains unchanged; no auto retry',async()=>{
 let calls=0;
 const api=new DeepWeaverApi('fixture',async(input,opts)=>{
  assert.equal(input,'/api/conversations/c1/messages');assert.equal(opts?.method,'POST');
  assert.deepEqual(JSON.parse(String(opts?.body)),calls===0?research:qa);
  calls++;return json(turn,calls===1?201:200);
 });
 await api.submit(cid,research);await api.submit(cid,qa);await api.submit(cid,qa);assert.equal(calls,3);
 await assert.rejects(()=>api.stream(cid,research,()=>{}),/Only report Q&A/);
});
test('HTTP errors are surfaced without leaking backend response details',async()=>{
 let count=0;
 const api=new DeepWeaverApi('fixture',async()=>{count++;return json({detail:'secret'},409);});
 await assert.rejects(()=>api.submit(cid,research),(err:unknown)=>err instanceof ApiError&&err.status===409&&!err.message.includes('secret'));assert.equal(count,1);
});
test('exports use backend formats and server filename',async()=>{
 for(const format of ['md','txt','docx'] as const){
  const api=new DeepWeaverApi('fixture',async(input)=>{assert.equal(input,'/api/conversations/c1/export?format='+format+'&include_research_artifacts=true&include_raw_sources=true');return new Response('bytes',{headers:{'Content-Disposition':'attachment; filename="Report.'+format+'"'}});});
  const r=await api.export(cid,format,true);assert.equal(r.filename,'Report.'+format);assert.equal(await r.blob.text(),'bytes');
 }
});
test('SSE split CRLF, multiline data, delta and terminal response',async()=>{
 const chunks=[': heartbeat\r\nevent: start\r\ndata: {}\r','\n\r\nevent: delta\r\ndata: {\r\ndata: "text":"hello"}\r\n\r\n',done];
 let text='';const result=await consumeTurnStream(makeStream(chunks),s=>text+=s);
 assert.equal(text,'hello');assert.deepEqual(result,turn);
});
test('SSE duplicate or 202 done does not create a client-generated answer',async()=>{
 const previous={...turn,created:false,assistant_message:{...turn.assistant_message,status:'streaming'}};
 const result=await consumeTurnStream(makeStream(['event: start\ndata: {}\n\nevent: done\ndata: '+JSON.stringify(previous)+'\n\n']),()=>assert.fail());
 assert.equal(result.created,false);assert.equal(result.assistant_message.status,'streaming');
});
test('SSE error, malformed JSON, premature EOF and missing start fail closed',async()=>{
 for(const chunks of [['event: start\ndata: {}\n\n'],['event: start\ndata: x\n\n'],['event: start\ndata: {}\n\nevent: error\ndata: {"status":502}\n\n'],[done]])
   await assert.rejects(()=>consumeTurnStream(makeStream(chunks),()=>{}));
});
test('stream POST has Bearer, SSE Accept and scoped body',async()=>{
 const api=new DeepWeaverApi('fixture',async(input,opts)=>{
  assert.equal(input,'/api/conversations/c1/messages/stream');assert.equal(new Headers(opts?.headers).get('Accept'),'text/event-stream');
  assert.equal(new Headers(opts?.headers).get('Authorization'),'Bearer fixture');assert.deepEqual(JSON.parse(String(opts?.body)),qa);
  return new Response('event: start\ndata: {}\n\n'+done,{headers:{'Content-Type':'text/event-stream'}});
 });
 assert.deepEqual(await api.stream(cid,qa,()=>{}),turn);
});
