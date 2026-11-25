export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  BACKUPS: R2Bucket;
  CONTROL: DurableObjectNamespace;
  DOCUMENTS: DurableObjectNamespace;
  JOBS: Queue<{ id: string }>;
  APP_ORIGIN: string;
  ENVIRONMENT: string;
  BETTER_AUTH_SECRET: string;
  PAYLOAD_KEY: string;
  INTERNAL_SECRET: string;
  ADMIN_SECRET: string;
  RESEND_API_KEY: string;
  RESEND_FROM: string;
  RESEND_WEBHOOK_SECRET: string;
  LLM_API_KEY: string;
  LLM_BASE_URL: string;
  LLM_MODEL: string;
}

export interface Actor { id: string; email: string; name: string; sessionId: string }
export interface PageRow {
  id: string; workspace_id: string; parent_id: string | null; kind: 'note' | 'database' | 'database_row';
  title: string; icon: string | null; position: number; full_width: number; revision: number;
  schema_version: number; generation: number; creator_id: string; created_at: number; updated_at: number;
  deleted_at: number | null; deletion_batch: string | null; initialized: number;
}
