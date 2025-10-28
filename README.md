Prompt Branches

Prompt Branches is an internal version-control workflow for prompt engineering: spin up named branches for each prompt, iterate on sub-branches as you explore variants, and promote the winning branch once you are ready. Every branch is executed against a pinned LLM (Gemini), logged as a reproducible run, and persisted to Supabase so the complete hierarchy lives inside the app—no external GitHub repository required.

### Why it exists
- Treat prompts like source code with branch-based experimentation.
- Capture context, parameters, and outputs for each run so changes stay auditable.
- Persist complete conversation trees in Supabase so the branching timeline is always reproducible.
- Navigate and grow prompt hierarchies visually, inspired by the GitHub repository list ➜ branch view.
- Keep the "bigger picture" intact by inheriting context from parent branches until you intentionally override it.
- Jump back into any branch and immediately see the context and prompt that produced its latest run.
- Let every sub-branch peek at its parent's context, prompt, and output so you never lose the reasoning chain.
- If a parent run has no explicit text context, its output embedding is still reused so the child prompt remains relevant. Text context is optional once a branch has produced output.
- When context is missing entirely, the UI seeds child branches with a fallback that includes the parent prompt and most recent output so the model still receives grounding text.

Requirements
- Node.js 18+
- Next.js App Router (TypeScript, TailwindCSS)
- Supabase project with a `runs` table for prompt history

Quick Start
- Copy .env.local.example to .env.local and fill in values (GEMINI_API_KEY and the Supabase keys at minimum).
- Provision a Supabase project and create the `runs` table below.
- Install deps: npm install
- Run dev server: npm run dev
- (Optional) Verify lint: npm run lint

Env Vars
- GEMINI_API_KEY (or GOOGLE_API_KEY) required for /api/run
- NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY required for persistence (client + server use the anon key)
- GEMINI_EMBEDDING_MODEL (optional, defaults to `text-embedding-004`) controls which Gemini embedding model is used when persisting branch output vectors

Supabase Table (required)
Use this minimal SQL in Supabase SQL editor:

```sql
create table if not exists public.runs (
  id text primary key,
  data jsonb not null,
  created_at timestamptz default now()
);

-- For local/testing convenience only (adjust for your security needs)
alter table public.runs enable row level security;
create policy "Allow anon select" on public.runs for select using (true);
create policy "Allow anon insert" on public.runs for insert with check (true);
```

API
- POST /api/run (Gemini + Supabase persistence)
  - Body: { branch, context, prompt, model?, temperature?, maxTokens? }
  - `context` is optional. The UI carries forward the parent branch's saved context or, if none exists, constructs a fallback block that includes the parent prompt and output so child prompts remain grounded.
  - Derive hierarchical metadata (parent branch) automatically from the `branch` path. Optional `parentBranch` can be supplied for clarity.
  - Response: { run, fullOutput }
  - Persists every run to Supabase before responding. Missing Supabase env variables will return a 502 error.

UI
- / — Conversation workspace consisting of:
  - GitHub-inspired conversation list showing each root prompt (branch) with run counts and recent activity.
  - Branch explorer tree that surfaces sub-branches beneath the selected conversation.
  - Latest saved input card that reveals the most recent context and prompt for the selected branch so you never lose track of how a branch was produced.
  - Parent snapshot card that exposes the parent branch's context, prompt, and output preview whenever you inspect a child branch (or pick a parent while authoring a new sub-branch).
  - Prompt form that requires picking a parent branch before creating a new branch (each prompt = branch, subsequent prompts = nested sub-branches) and automatically carries the parent's saved context forward. Root branches may be created without a context; sub-branches continue to require one so downstream prompts retain parent guidance, but users no longer need to edit the context field manually.
  - Branch names auto-fill with a suggested slug derived from the new prompt and parent output, while still letting you edit the field freely.
  - Result panel with metadata chips for the selected run.
- /runs — Lists persisted runs from Supabase and includes a filter input. If Supabase env is not configured, the page surfaces a blocking error message.

Notes
- No analytics or tracking included.
- Good error handling in API routes and UI alerts.
- The Supabase integration is optional; if not configured, runs are not persisted.
- Legacy scaffolding and duplicate config files (e.g., `src/app`, `next.config.ts`, `postcss.config.mjs`) were removed so the project relies solely on the canonical Next.js/Tailwind setup.
