import { NextResponse } from 'next/server';
import { z } from 'zod';

const schema = z.object({
  branch: z.string().min(1, 'branch is required'),
  promptFileContent: z.string().min(1, 'promptFileContent is required'),
  path: z.string().optional(),
});

export async function POST(req: Request) {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_REPO_OWNER;
  const repo = process.env.GITHUB_REPO_NAME;
  const defaultBranch = process.env.GITHUB_DEFAULT_BRANCH || 'main';

  if (!token || !owner || !repo) {
    return NextResponse.json(
      { error: 'GitHub env not configured (GITHUB_TOKEN, GITHUB_REPO_OWNER, GITHUB_REPO_NAME)' },
      { status: 500 }
    );
  }

  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await req.json());
  } catch (err: unknown) {
    const message = err instanceof z.ZodError ? err.errors.map(issue => issue.message).join(', ') : err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: 'Invalid body', details: message },
      { status: 400 }
    );
  }

  const branch = body.branch;
  const path = body.path || `prompts/${branch}.txt`;
  const contentBase64 = Buffer.from(body.promptFileContent, 'utf8').toString('base64');

  const gh = async (url: string, init?: RequestInit) => {
    const res = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`GitHub API ${res.status}: ${text}`);
    }
    return res.json();
  };

  try {
    // 1) Get base ref SHA for default branch
    const refData = await gh(`https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${defaultBranch}`);
    const baseSha = refData?.object?.sha;
    if (!baseSha) throw new Error('Could not determine base SHA');

    // 2) Create new branch ref
    await gh(`https://api.github.com/repos/${owner}/${repo}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseSha }),
    });

    // 3) Commit prompt file to the new branch
    const message = `feat(prompt): add prompt for branch ${branch}`;
    const upload = await gh(`https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`, {
      method: 'PUT',
      body: JSON.stringify({
        message,
        content: contentBase64,
        branch,
      }),
    });

    return NextResponse.json({ branch, path, commit: upload?.commit?.sha ?? null });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'GitHub operation failed', details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

