export type ViewId = 'dashboard' | 'knowledge' | 'chat' | 'inspector' | 'logs';
export type MessageStatus = 'pending' | 'streaming' | 'completed' | 'failed' | 'interrupted';
export type RunStatus = 'pending' | 'running' | 'completed' | 'failed' | 'interrupted';
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export interface Conversation {
  id: string; title: string; scope: Record<string, Json>; memory_enabled: boolean;
  memory_window: number | null; memory_scope: 'thread'; summarize_history: boolean;
  is_archived: boolean; created_at: string; updated_at: string;
}
export interface Message {
  id: string; conversation_id: string; role: 'user' | 'assistant';
  content: string; sequence: number; status: MessageStatus;
  metadata: Record<string, Json>; request_id: string; created_at: string; updated_at: string;
}
export interface ResearchRun {
  id: string; message_id: string; topic: string; search_results: string | null;
  scraped_content: string | null; report: string | null; feedback: string | null;
  status: RunStatus; created_at: string; completed_at: string | null;
}
export interface Page<T> { items: T[]; total: number; limit: number; offset: number }
export interface Thread { conversation: Conversation; messages: Message[]; runs: ResearchRun[] }
export type TurnRequest = { content: string; request_id: string; mode: 'research'; research_run_id: null }
  | { content: string; request_id: string; mode: 'qa'; research_run_id: string };
export interface TurnResponse { user_message: Message; assistant_message: Message; created: boolean; research_run: ResearchRun | null }
export type MemoryUpdate = Partial<Pick<Conversation, 'memory_enabled' | 'memory_window' | 'memory_scope'>>;
export type ExportFormat = 'md' | 'txt' | 'docx';
