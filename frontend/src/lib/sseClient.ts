import type { TurnResponse } from '../types/backend.ts';

export class StreamError extends Error {}
export interface SSEFrame { event: string; data: string }

export function frameFromBlock(block: string): SSEFrame | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of block.split(/\r\n|\n|\r/)) {
    if (!line || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const key = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (key === 'event') event = value;
    if (key === 'data') data.push(value);
  }
  return data.length ? { event, data: data.join('\n') } : null;
}

export async function consumeTurnStream(
  stream: ReadableStream<Uint8Array>,
  onDelta: (text: string) => void,
): Promise<TurnResponse> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let started = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      // Keep a trailing CR until the next chunk so CRLF split boundaries work.
      const normalized = done ? buffer.replace(/\r\n|\r/g, '\n')
        : buffer.replace(/\r\n|\r(?!$)/g, '\n');
      buffer = normalized;
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        const frame = frameFromBlock(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        if (!frame || !['start', 'delta', 'done', 'error'].includes(frame.event)) continue;
        let payload: any;
        try { payload = JSON.parse(frame.data); } catch { throw new StreamError('Invalid SSE payload. Refresh persisted history.'); }
        if (frame.event === 'error') throw new StreamError('The backend could not complete the streamed answer. Refresh persisted history.');
        if (frame.event === 'start') { started = true; continue; }
        if (!started) throw new StreamError('SSE start event missing.');
        if (frame.event === 'delta') {
          if (typeof payload?.text !== 'string') throw new StreamError('Invalid SSE delta.');
          onDelta(payload.text);
        }
        if (frame.event === 'done') {
          if (!payload?.assistant_message?.id || !payload?.user_message?.id ||
              typeof payload.created !== 'boolean' || payload.research_run !== null) {
            throw new StreamError('Invalid terminal response. Refresh persisted history.');
          }
          return payload as TurnResponse;
        }
      }
      if (done) throw new StreamError('Connection ended without a done event. Refresh before sending again.');
    }
  } finally { try { await reader.cancel(); } catch {} reader.releaseLock(); }
}
