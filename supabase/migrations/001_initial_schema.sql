-- Graphics Punching Production Schema Migration
-- Idempotent migration safe for repeated execution and preserves existing production rows.

CREATE TABLE IF NOT EXISTS public.site_state (
  id TEXT PRIMARY KEY DEFAULT 'production',
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  portfolio_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  leads JSONB NOT NULL DEFAULT '[]'::jsonb,
  email_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  publish_note TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chat_conversations (
  id TEXT PRIMARY KEY,
  visitor_id TEXT,
  visitor_name TEXT DEFAULT 'Website Visitor',
  visitor_email TEXT DEFAULT '',
  visitor_phone TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  unread_for_admin INTEGER NOT NULL DEFAULT 0,
  unread_for_visitor INTEGER NOT NULL DEFAULT 0,
  last_message TEXT DEFAULT '',
  last_event_type TEXT DEFAULT '',
  needs_admin_follow_up BOOLEAN NOT NULL DEFAULT false,
  session_info JSONB NOT NULL DEFAULT '{}'::jsonb,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Non-destructive column additions if upgrading an older schema
ALTER TABLE public.site_state ADD COLUMN IF NOT EXISTS publish_note TEXT DEFAULT '';
ALTER TABLE public.site_state ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.chat_conversations ADD COLUMN IF NOT EXISTS needs_admin_follow_up BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.chat_conversations ADD COLUMN IF NOT EXISTS session_info JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.chat_conversations ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.chat_conversations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Indexes for fast lookup by visitor and inbox ordering
CREATE INDEX IF NOT EXISTS idx_chat_conversations_visitor_id
  ON public.chat_conversations (visitor_id);

CREATE INDEX IF NOT EXISTS idx_chat_conversations_updated_at
  ON public.chat_conversations (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_conversations_status
  ON public.chat_conversations (status);

-- Strict Row Level Security: only backend service_role may read/write these tables
ALTER TABLE public.site_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.site_state FROM anon, authenticated;
REVOKE ALL ON TABLE public.chat_conversations FROM anon, authenticated;
