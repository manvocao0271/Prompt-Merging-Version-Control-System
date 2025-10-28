import { NextRequest, NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { GoogleGenAI } from '@google/genai';
import { requireSupabaseClient } from '@/lib/supabase';
import { sha256Hex } from '@/lib/hash';
import type { RunRecord } from '@/lib/types';

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const body = await req.json();
    const sourceBranch = String(body?.sourceBranch || '').trim();
    const targetBranch = String(body?.targetBranch || '').trim();
    const strategy = String(body?.strategy || 'merge') as 'merge' | 'fast-forward' | 'squash';
    if (!sourceBranch || !targetBranch) {
      return NextResponse.json({ error: 'sourceBranch and targetBranch are required' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Missing GEMINI_API_KEY or GOOGLE_API_KEY' }, { status: 500 });
    }
    const supabase = requireSupabaseClient();

    // helper: get latest run for a branch
    type RunRow = { id: string; data: RunRecord; created_at: string };

    const getLatest = async (branch: string) => {
      const { data, error } = await supabase
        .from('runs')
        .select('id, data, created_at')
        .eq('data->>branch', branch)
        .order('created_at', { ascending: false })
        .limit(1);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as RunRow[];
      const row = rows[0];
      return row ? row.data : null;
    };

    const [sourceRun, targetRun] = await Promise.all([
      getLatest(sourceBranch),
      getLatest(targetBranch),
    ]);

    const sourceContext = sourceRun?.input?.context?.trim() || '';
    const sourcePrompt = sourceRun?.input?.prompt?.trim() || '';
    const sourceOutput = sourceRun?.outputPreview?.trim() || '';
    const targetContext = targetRun?.input?.context?.trim() || '';
    const targetPrompt = targetRun?.input?.prompt?.trim() || '';
    const targetOutput = targetRun?.outputPreview?.trim() || '';

    const mergedContext = [
      sourceContext && `# Source (${sourceBranch}) context\n${sourceContext}`,
      sourcePrompt && `# Source prompt\n${sourcePrompt}`,
      sourceOutput && `# Source output\n${sourceOutput}`,
      targetContext && `# Target (${targetBranch}) context\n${targetContext}`,
      targetPrompt && `# Target prompt\n${targetPrompt}`,
      targetOutput && `# Target output\n${targetOutput}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const gen = new GoogleGenAI({ apiKey });
    const promptText = `You will synthesize a single improved prompt and guidance for the target branch.\n\nStrategy: ${strategy}.\n\nReturn:\n- Proposed prompt (concise).\n- Notes (brief list of changes).`;

    const result = await gen.models.generateContent({
      model: process.env.MERGE_MODEL || 'gemini-2.0-flash-001',
      contents: [{ role: 'user', parts: [{ text: `${promptText}\n\n${mergedContext || '(no context provided)'} ` }]}],
      config: { temperature: 0.2, maxOutputTokens: 800 },
    });

    const fullOutput = result.text ?? '';

    const run: RunRecord = {
      id: nanoid(),
      branch: targetBranch,
      parentBranch: targetRun?.parentBranch ?? null,
      model: process.env.MERGE_MODEL || 'gemini-2.0-flash-001',
      params: { temperature: 0.2, maxTokens: 800 },
      contextDigest: sha256Hex(mergedContext),
      input: {
        context: mergedContext,
        prompt: `MERGE: ${sourceBranch} -> ${targetBranch} (${strategy})`,
      },
      outputPreview: fullOutput.slice(0, 500),
      outputUri: null,
      metrics: { latencyMs: Date.now() - started },
      outputEmbedding: null,
      inheritedEmbeddings: undefined,
      parentSnapshot: targetRun
        ? {
            branch: targetRun.branch,
            runId: targetRun.id,
            context: targetRun.input?.context ?? null,
            prompt: targetRun.input?.prompt ?? null,
            output: targetRun.outputPreview ?? null,
            createdAt: targetRun.createdAt,
          }
        : null,
      mergeInfo: { sourceBranch, strategy },
      createdAt: new Date().toISOString(),
    };

    const { error: insertError } = await supabase.from('runs').insert([{ id: run.id, data: run }]);
    if (insertError) throw new Error(insertError.message);

    return NextResponse.json({ run, fullOutput });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: 'Merge failed', details: message },
      { status: 500 }
    );
  }
}

