// src/app/api/run/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { GoogleGenAI } from '@google/genai';
import { sha256Hex } from '@/lib/hash';
import { requireSupabaseClient, saveRun } from '@/lib/supabase';
import type { ParentSnapshot, RunRecord } from '@/lib/types';

type EmbedContentResponse = {
  embedding?: { values?: number[] } | null;
  embeddings?: Array<{ values?: number[] | undefined } | null> | null;
};

export async function POST(req: NextRequest) {
  const t0 = Date.now();
  try {
    const {
      branch,
      parentBranch,
      context,
      prompt,
      parentEmbedding,
      // Pick a model your key supports on the default API version (beta):
      model = 'gemini-2.0-flash-001',
      temperature = 0.2,
      maxTokens = 800
    } = await req.json();

    const trimmedBranch = typeof branch === 'string' ? branch.trim() : '';
    const trimmedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    const trimmedContext = typeof context === 'string' ? context.trim() : '';

    if (!trimmedBranch || !trimmedPrompt) {
      return NextResponse.json({ error: 'branch and prompt are required' }, { status: 400 });
    }
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Missing GEMINI_API_KEY or GOOGLE_API_KEY' }, { status: 500 });
    }
    const supabase = requireSupabaseClient();

    const providedParent = typeof parentBranch === 'string' && parentBranch.trim().length > 0
      ? parentBranch.trim()
      : null;
    const derivedParent = providedParent ?? (trimmedBranch.includes('/') ? trimmedBranch.split('/').slice(0, -1).join('/') : null);

    const effectiveContext = trimmedContext || '';

    const inheritedEmbeddings: Array<{ branch: string; embedding: number[]; runId?: string | null; createdAt?: string | null }> = [];
    const resolvedParentEmbedding = Array.isArray(parentEmbedding) && parentEmbedding.every(value => typeof value === 'number')
      ? parentEmbedding as number[]
      : null;
    if (resolvedParentEmbedding && derivedParent) {
      inheritedEmbeddings.push({ branch: derivedParent, embedding: resolvedParentEmbedding, runId: null, createdAt: null });
    }

    let parentSnapshot: ParentSnapshot | null = null;

    if (derivedParent) {
      try {
        const { data: parentRows, error: parentError } = await supabase
          .from('runs')
          .select('id, created_at, data')
          .eq('data->>branch', derivedParent)
          .order('created_at', { ascending: false })
          .limit(1);
        if (!parentError && parentRows && parentRows.length > 0) {
          const parentData = parentRows[0].data as RunRecord;
          const parentRunId = parentRows[0].id ?? parentData?.id ?? null;
          parentSnapshot = {
            branch: parentData?.branch ?? derivedParent,
            runId: parentRunId,
            context: parentData?.input?.context ?? null,
            prompt: parentData?.input?.prompt ?? null,
            output: parentData?.outputPreview ?? null,
            createdAt: parentRows[0].created_at ?? parentData?.createdAt ?? null
          };
          const parentEmbeddingFromDb = Array.isArray(parentData?.outputEmbedding) && parentData.outputEmbedding.every(value => typeof value === 'number')
            ? parentData.outputEmbedding
            : null;
          if (parentEmbeddingFromDb) {
            const existing = inheritedEmbeddings.find(item => item.branch === derivedParent);
            if (existing) {
              existing.runId = parentRunId;
              existing.createdAt = parentSnapshot.createdAt ?? null;
              existing.embedding = parentEmbeddingFromDb;
            } else {
              inheritedEmbeddings.push({
                branch: derivedParent,
                embedding: parentEmbeddingFromDb,
                runId: parentRunId,
                createdAt: parentSnapshot.createdAt ?? null
              });
            }
          }
        }
      } catch (parentFetchError) {
        console.error('Failed to load parent embedding', parentFetchError);
      }
    }

    const ai = new GoogleGenAI({ apiKey }); // default API version
  const sys = `You are a precise AI that follows the repo context and produces reviewable outputs.`;
  const contextSection = effectiveContext ? effectiveContext.slice(0, 4000) : '(no context provided)';
  const user = `# CONTEXT
${contextSection}
# PROMPT (branch: ${trimmedBranch})
${trimmedPrompt}`;

    const resp = await ai.models.generateContent({
      model, // e.g. 'gemini-2.0-flash-001' or 'gemini-1.5-pro-001'
      contents: [{ role: 'user', parts: [{ text: `${sys}\n\n${user}` }]}],
      config: { temperature, maxOutputTokens: maxTokens }
    });

    const text = resp.text ?? '';
    const createdAt = new Date().toISOString();
    const embeddingModel = process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004';
    let outputEmbedding: number[] | null = null;
    try {
      const embeddingResp = await ai.models.embedContent({
        model: embeddingModel,
        contents: [{ role: 'user', parts: [{ text }]}]
      }) as EmbedContentResponse;
      const embeddingValues = embeddingResp?.embedding?.values || embeddingResp?.embeddings?.[0]?.values;
      if (Array.isArray(embeddingValues) && embeddingValues.every((value: unknown) => typeof value === 'number')) {
        outputEmbedding = embeddingValues as number[];
      }
    } catch (embedErr) {
      console.error('Failed to generate output embedding', embedErr);
    }

    const run: RunRecord = {
      id: nanoid(),
      branch: trimmedBranch,
      parentBranch: derivedParent,
      model,
      params: { temperature, maxTokens },
      contextDigest: sha256Hex(effectiveContext),
      input: {
        context: effectiveContext,
        prompt: trimmedPrompt,
        parentEmbedding: resolvedParentEmbedding ?? null
      },
      outputPreview: text.slice(0, 500),
      outputUri: null,
      metrics: {
        latencyMs: Date.now() - t0
      },
      outputEmbedding,
      inheritedEmbeddings: inheritedEmbeddings.length ? inheritedEmbeddings : undefined,
      parentSnapshot,
      createdAt
    };

    await saveRun(run);

    return NextResponse.json({
      run,
      fullOutput: text
    });
  } catch (e: unknown) {
    return NextResponse.json({ error: 'Failed to run model', details: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const payload = await req
      .json()
      .catch(() => ({})) as { conversation?: unknown; branch?: unknown };
    const maybeConversation =
      typeof payload?.conversation === 'string'
        ? payload.conversation.trim()
        : typeof payload?.branch === 'string'
        ? payload.branch.trim()
        : '';

    const conversation = maybeConversation;
    if (!conversation) {
      return NextResponse.json(
        { error: 'conversation is required' },
        { status: 400 }
      );
    }

    const supabase = requireSupabaseClient();

    const exactDelete = await supabase
      .from('runs')
      .delete()
      .eq('data->>branch', conversation);
    if (exactDelete.error) {
      throw new Error(exactDelete.error.message);
    }

    const prefixPattern = `${conversation}/%`;
    const subtreeDelete = await supabase
      .from('runs')
      .delete()
      .like('data->>branch', prefixPattern);
    if (subtreeDelete.error) {
      throw new Error(subtreeDelete.error.message);
    }

    return NextResponse.json({ ok: true, deletedConversation: conversation });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: 'Failed to delete conversation', details: message },
      { status: 500 }
    );
  }
}
