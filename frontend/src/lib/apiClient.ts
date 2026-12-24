import type { Conversation, ExportFormat, MemoryUpdate, Message, Page, ResearchRun, Thread, TurnRequest, TurnResponse } from '../types/backend.ts';
import { consumeTurnStream } from './sseClient.ts';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.name = 'ApiError'; this.status = status; }
}
const conversationPath = (id: string) => '/api/conversations/' + encodeURIComponent(id);
export const messagePath = (id: string) => conversationPath(id) + '/messages';

export async function collectPages<T extends { id: string }>(
  get: (offset: number) => Promise<Page<T>>,
): Promise<T[]> {
  const result = new Map<string, T>();
  let offset = 0;
  while (true) {
    const page = await get(offset);
    if (!Array.isArray(page.items) || page.offset !== offset || !Number.isInteger(page.total) || page.total < 0)
      throw new Error('Invalid paginated API response.');
    for (const item of page.items) result.set(item.id, item);
    offset += page.items.length;
    if (offset >= page.total) return [...result.values()];
    if (!page.items.length) throw new Error('Pagination changed during loading; refresh.');
  }
}

export class DeepWeaverApi {
  private readonly token: string;
  private readonly transport: typeof fetch;
  constructor(token: string, transport: typeof fetch = (input, init) => fetch(input, init)) { this.token = token; this.transport = transport; }
  async request(path: string, options: RequestInit = {}, authenticated = true): Promise<Response> {
    if (!path.startsWith('/api/') || path.includes('\\')) throw new Error('Invalid API path.');
    const headers = new Headers(options.headers);
    if (authenticated) {
      if (!this.token) throw new ApiError(401, 'Connect to the backend first.');
      headers.set('Authorization', 'Bearer ' + this.token);
    }
    if (options.body) headers.set('Content-Type', 'application/json');
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    let response: Response;
    try { response = await this.transport(path, { ...options, headers, cache: 'no-store', credentials: 'omit', redirect: 'error' }); }
    catch (e) { if (options.signal?.aborted) throw e; throw new Error('Backend connection failed. Check the local server and Vite proxy.'); }
    if (!response.ok) {
      const label: Record<number, string> = { 401: 'Authentication failed. Disconnect and reconnect with a valid token.',
        403: 'Access denied.', 404: 'Resource not found or not accessible.', 409: 'Resource is busy or changed; refresh.',
        422: 'Request rejected by backend validation.', 501: 'Backend feature is not configured.',
        502: 'Backend AI response could not be completed.', 503: 'Backend unavailable.' };
      throw new ApiError(response.status, label[response.status] || 'Backend returned HTTP ' + response.status + '.');
    }
    return response;
  }
  private async json<T>(path: string, options: RequestInit = {}, auth = true): Promise<T> {
    const response = await this.request(path, options, auth);
    return await response.json() as T;
  }
  health(signal?: AbortSignal) { return this.json<{status: string; service: string}>('/api/health', { signal }, false); }
  databaseHealth(signal?: AbortSignal) { return this.json<{status: string; database: string}>('/api/health/db', { signal }); }
  generateToken(signal?: AbortSignal) {
    return this.json<{owner_id: string; access_token: string; token_type: string}>('/api/auth/generate-token', { method: 'POST', signal }, false);
  }
  list(archived: boolean, signal?: AbortSignal) {
    return collectPages<Conversation>(offset => this.json('/api/conversations?limit=100&offset=' + offset + '&archived=' + archived, { signal }));
  }
  create(title: string, signal?: AbortSignal) {
    return this.json<Conversation>('/api/conversations', { method: 'POST', body: JSON.stringify({ title }), signal });
  }
  get(id: string, signal?: AbortSignal) { return this.json<Conversation>(conversationPath(id), { signal }); }
  update(id: string, patch: Partial<Pick<Conversation, 'title' | 'is_archived'>>, signal?: AbortSignal) {
    return this.json<Conversation>(conversationPath(id), { method: 'PATCH', body: JSON.stringify(patch), signal });
  }
  memory(id: string, patch: MemoryUpdate, signal?: AbortSignal) {
    return this.json<Conversation>(conversationPath(id) + '/memory', { method: 'PATCH', body: JSON.stringify(patch), signal });
  }
  async clear(id: string, signal?: AbortSignal) { await this.request(messagePath(id), { method: 'DELETE', signal }); }
  async remove(id: string, signal?: AbortSignal) { await this.request(conversationPath(id), { method: 'DELETE', signal }); }
  messages(id: string, signal?: AbortSignal) {
    return collectPages<Message>(offset => this.json(messagePath(id) + '?limit=100&offset=' + offset, { signal }));
  }
  message(id: string, mid: string, signal?: AbortSignal) {
    return this.json<Message>(messagePath(id) + '/' + encodeURIComponent(mid), { signal });
  }
  runs(id: string, mid: string, signal?: AbortSignal) {
    return this.json<ResearchRun[]>(messagePath(id) + '/' + encodeURIComponent(mid) + '/research-runs', { signal });
  }
  run(id: string, rid: string, signal?: AbortSignal) {
    return this.json<ResearchRun>(conversationPath(id) + '/research-runs/' + encodeURIComponent(rid), { signal });
  }
  async threadCore(id: string, signal?: AbortSignal): Promise<{ conversation: Conversation; messages: Message[] }> {
    const [conversation, messages] = await Promise.all([this.get(id, signal), this.messages(id, signal)]);
    return { conversation, messages: messages.sort((a,b) => a.sequence-b.sequence) };
  }
  async threadRuns(id: string, messages: Message[], signal?: AbortSignal, onBatch?: (runs: ResearchRun[]) => void): Promise<ResearchRun[]> {
    const runs: ResearchRun[] = [];
    const assistants = messages.filter(m => m.role === 'assistant');
    for (let i = 0; i < assistants.length; i += 5) {
      const lists = await Promise.all(assistants.slice(i, i + 5).map(m => this.runs(id, m.id, signal)));
      const batch = lists.flat();
      runs.push(...batch);
      if (signal?.aborted) return runs;
      onBatch?.(batch);
    }
    return runs;
  }
  async thread(id: string, signal?: AbortSignal): Promise<Thread> {
    const core = await this.threadCore(id, signal);
    const runs = await this.threadRuns(id, core.messages, signal);
    return { ...core, runs };
  }
  submit(id: string, body: TurnRequest, signal?: AbortSignal) {
    return this.json<TurnResponse>(messagePath(id), { method: 'POST', body: JSON.stringify(body), signal });
  }
  async stream(id: string, body: TurnRequest, onDelta: (text: string) => void, signal?: AbortSignal) {
    if (body.mode !== 'qa') throw new Error('Only report Q&A supports streaming.');
    const res = await this.request(messagePath(id) + '/stream', { method: 'POST', body: JSON.stringify(body), headers: { Accept: 'text/event-stream' }, signal });
    if (!res.body || !res.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream')) throw new Error('Expected an SSE response.');
    return consumeTurnStream(res.body, onDelta);
  }
  async export(id: string, format: ExportFormat, includeRaw: boolean, signal?: AbortSignal) {
    const res = await this.request(conversationPath(id) + '/export?format=' + format + '&include_research_artifacts=true&include_raw_sources=' + includeRaw,
      { headers: { Accept: '*/*' }, signal });
    const serverName = res.headers.get('content-disposition')?.match(/filename="([^"]+)"/i)?.[1];
    const filename = (serverName || 'deepweaver-' + id + '.' + format).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    return { blob: await res.blob(), filename };
  }
}
