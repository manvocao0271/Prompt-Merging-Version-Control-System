-- Ensure the extension for UUIDs exists (optional but useful)
create extension if not exists "uuid-ossp";

-- Core table to store prompt runs
create table if not exists public.runs (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- Helpful index for ordering/filtering by creation time
create index if not exists runs_created_at_idx on public.runs (created_at desc);

-- Optional index for querying by branch inside JSON payload
create index if not exists runs_branch_idx on public.runs ((data ->> 'branch'));

-- Row Level Security so the anon key can insert/read
alter table public.runs enable row level security;

-- Allow inserts from the anon role (used by the Next.js app)
create policy "Allow anon insert" on public.runs
  for insert
  with check (auth.role() = 'anon');

-- Allow selects from the anon role to power /runs page
create policy "Allow anon select" on public.runs
  for select
  using (auth.role() = 'anon');

-- Optional convenience view to inspect stored runs without JSON traversal
create or replace view public.runs_view as
select
  id,
  created_at,
  data ->> 'branch'       as branch,
  data ->> 'model'        as model,
  data -> 'metrics' ->> 'latencyMs' as latency_ms,
  left(data ->> 'outputPreview', 200) as output_preview
from public.runs
order by created_at desc;