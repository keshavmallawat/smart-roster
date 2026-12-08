-- Run once in the Supabase SQL editor.
create table if not exists documents (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- The app talks to this table only through its own server route using the service key,
-- so no browser policies are needed. Turning RLS on with no policies blocks direct access.
alter table documents enable row level security;
