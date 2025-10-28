"use client";
import React, { useEffect, useMemo, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';
import type { RunRecord } from '@/lib/types';

type Row = { id: string; data: RunRecord; created_at: string };

export default function RunsPage() {
  const supabase = getSupabaseClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!supabase) return;
    let isMounted = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const { data, error } = await supabase
          .from('runs')
          .select('id, data, created_at')
          .order('created_at', { ascending: false })
          .limit(200);
        if (!isMounted) return;
        if (error) {
          setError(error.message);
        } else {
          const incoming = Array.isArray(data) ? data as Row[] : [];
          setRows(incoming);
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [supabase]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter(r =>
      r.data.branch.toLowerCase().includes(term) ||
      r.data.model.toLowerCase().includes(term) ||
      r.data.input.prompt.toLowerCase().includes(term)
    );
  }, [q, rows]);

  if (!supabase) {
    return (
      <div className="card space-y-2">
        <h2 className="text-lg font-semibold">Runs</h2>
        <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          Supabase credentials are missing. Prompt Branches now requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY so every prompt branch is persisted. Configure these variables before running prompts.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Runs</h2>
        <input className="input max-w-xs" placeholder="Filter by branch/model/prompt" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="card">
        {loading ? (
          <p className="muted">Loading…</p>
        ) : error ? (
          <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>
        ) : filtered.length === 0 ? (
          <p className="muted">No runs found.</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {filtered.map(r => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm text-slate-600">
                    <span className="mr-2 rounded-full bg-slate-100 px-2 py-1">{r.data.branch}</span>
                    <span className="mr-2 rounded-full bg-slate-100 px-2 py-1">{r.data.model}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-1">{new Date(r.created_at || r.data.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {r.data.metrics.totalTokens ? `${r.data.metrics.totalTokens} tok` : `${r.data.metrics.latencyMs} ms`}
                  </div>
                </div>
                <div className="mt-2 text-sm text-slate-800 line-clamp-2">
                  {r.data.outputPreview}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

