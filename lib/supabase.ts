import { createClient, SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (client) return client;
  client = createClient(url, key);
  return client;
}

export function requireSupabaseClient(): SupabaseClient {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }
  return supabase;
}

export async function saveRun(run: unknown) {
  const supabase = requireSupabaseClient();
  let id: string | null = null;
  if (typeof run === 'object' && run !== null && 'id' in run) {
    const candidate = (run as { id?: unknown }).id;
    if (typeof candidate === 'string') {
      id = candidate;
    }
  }
  const { error } = await supabase.from('runs').insert([{ id, data: run }]);
  if (error) {
    throw new Error(`Failed to persist run: ${error.message}`);
  }
  return { persisted: true };
}

