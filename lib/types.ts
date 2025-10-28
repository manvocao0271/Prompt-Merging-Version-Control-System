export type RunParams = {
  temperature?: number;
  maxTokens?: number;
};

export type RunInput = {
  branch: string;
  context: string;
  prompt: string;
  model?: string;
  parentBranch?: string | null;
  temperature?: number;
  maxTokens?: number;
  parentEmbedding?: number[] | null;
};

export type RunMetrics = {
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
};

export type ParentSnapshot = {
  branch: string;
  runId?: string | null;
  context?: string | null;
  prompt?: string | null;
  output?: string | null;
  createdAt?: string | null;
};

export type MergeInfo = {
  sourceBranch: string;
  sourceRunId?: string | null;
  strategy?: 'fast-forward' | 'squash' | 'merge';
};

export type RunRecord = {
  id: string;
  branch: string;
  parentBranch?: string | null;
  model: string;
  params: RunParams;
  contextDigest: string;
  input: {
    context: string;
    prompt: string;
    parentEmbedding?: number[] | null;
  };
  outputPreview: string;
  outputUri?: string | null;
  metrics: RunMetrics;
  outputEmbedding?: number[] | null;
  inheritedEmbeddings?: Array<{
    branch: string;
    embedding: number[];
    runId?: string | null;
    createdAt?: string | null;
  }>;
  parentSnapshot?: ParentSnapshot | null;
  mergeInfo?: MergeInfo | null;
  createdAt: string; // ISO
};

export type RunResponse = {
  run: RunRecord;
  fullOutput: string;
};

