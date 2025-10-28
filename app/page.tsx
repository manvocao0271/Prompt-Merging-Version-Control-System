"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import CodeBlock from "@/components/CodeBlock";
import type { RunRecord, RunResponse } from "@/lib/types";
import { getSupabaseClient } from "@/lib/supabase";
import {
  Box,
  Stack,
  Typography,
  TextField,
  Button as MUIButton,
  Divider,
  Paper,
  Grid,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select as MUISelect,
} from "@mui/material";

/* ----------------------------- Types & helpers ---------------------------- */

type BranchNode = {
  name: string;
  fullPath: string;
  runs: RunRecord[];
  children: BranchNode[];
  lastRunAt: number | null;
};

type ConversationSummary = {
  name: string;
  runs: RunRecord[];
  lastRunAt: number;
  totalBranches: number;
  runCount: number;
};

type RunRow = { id: string; data: RunRecord; created_at: string };

function formatRelativeTime(date: Date): string {
  if (Number.isNaN(date.getTime())) return "unknown";
  const diff = date.getTime() - Date.now();
  const units: Array<{ unit: Intl.RelativeTimeFormatUnit; value: number }> = [
    { unit: "year", value: 1000 * 60 * 60 * 24 * 365 },
    { unit: "month", value: 1000 * 60 * 60 * 24 * 30 },
    { unit: "day", value: 1000 * 60 * 60 * 24 },
    { unit: "hour", value: 1000 * 60 * 60 },
    { unit: "minute", value: 1000 * 60 },
    { unit: "second", value: 1000 },
  ];
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const { unit, value } of units) {
    if (Math.abs(diff) >= value || unit === "second")
      return rtf.format(Math.round(diff / value), unit);
  }
  return date.toLocaleString();
}

function annotateNode(node: BranchNode): number | null {
  const childTimes: number[] = [];
  node.children.forEach((child) => {
    const t = annotateNode(child);
    if (t !== null) childTimes.push(t);
  });
  const runTimes = node.runs
    .map((r) => new Date(r.createdAt).getTime())
    .filter((t) => !Number.isNaN(t));
  const times = [...childTimes, ...runTimes];
  const maxTime = times.length ? Math.max(...times) : null;
  node.lastRunAt = maxTime;
  node.children.sort(
    (a, b) =>
      (b.lastRunAt ?? -Infinity) - (a.lastRunAt ?? -Infinity) ||
      a.name.localeCompare(b.name)
  );
  return node.lastRunAt;
}

function buildBranchTree(rootName: string, runs: RunRecord[]): BranchNode {
  const root: BranchNode = {
    name: rootName,
    fullPath: rootName,
    runs: [],
    children: [],
    lastRunAt: null,
  };
  const map = new Map<string, BranchNode>([[rootName, root]]);
  const ensure = (path: string): BranchNode => {
    let node = map.get(path);
    if (node) return node;
    node = {
      name: path.split("/").pop() ?? path,
      fullPath: path,
      runs: [],
      children: [],
      lastRunAt: null,
    };
    const parent = path.includes("/")
      ? path.slice(0, path.lastIndexOf("/"))
      : null;
    if (parent) ensure(parent).children.push(node);
    else root.children.push(node);
    map.set(path, node);
    return node;
  };
  runs.forEach((run) => {
    if (!run.branch) return;
    const segs = run.branch.split("/").filter(Boolean);
    let p = "";
    segs.forEach((s, i) => {
      p = p ? `${p}/${s}` : s;
      const n = ensure(p);
      if (i === segs.length - 1) n.runs.push(run);
    });
  });
  annotateNode(root);
  return root;
}

function flattenBranchPaths(node: BranchNode): string[] {
  const paths = [node.fullPath];
  node.children.forEach((c) => paths.push(...flattenBranchPaths(c)));
  return paths;
}

function findBranchNode(
  node: BranchNode,
  path: string | null
): BranchNode | null {
  if (!path) return null;
  if (node.fullPath === path) return node;
  for (const child of node.children) {
    const m = findBranchNode(child, path);
    if (m) return m;
  }
  return null;
}

/** ---- tiny helpers referenced in newer code ---- **/
const getRunContext = (run: RunRecord | null | undefined) =>
  run?.input?.context ?? "";
const getRunPrompt = (run: RunRecord | null | undefined) =>
  run?.input?.prompt ?? "";
const getRunOutput = (run: RunRecord | null | undefined) =>
  run?.outputPreview ?? "";

/** Build a readable inherited context from the latest snapshot */
function buildInheritedContext(
  latest: RunRecord,
  opts?: { includeCurrentDetails?: boolean }
) {
  const parts: string[] = [];
  const ctx = getRunContext(latest).trim();
  const pr = getRunPrompt(latest).trim();
  const out = getRunOutput(latest).trim();
  if (ctx) parts.push(`# Inherited context\n${ctx}`);
  if (opts?.includeCurrentDetails) {
    if (pr) parts.push(`# Parent prompt\n${pr}`);
    if (out) parts.push(`# Parent output\n${out}`);
  }
  return parts.join("\n\n");
}

/** Suggest a slugged branch name based on prompt and optional parent */
function generateBranchSuggestion(
  prompt: string,
  parentRun: RunRecord | null
): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 5)
      .join("-");
  const leafOfParent =
    parentRun?.branch?.split("/").pop()?.replace(/[^a-z0-9-]/gi, "") ?? "";
  const base = slug(prompt || "new-branch");
  return leafOfParent ? `${leafOfParent}-${base}` : base;
}

/* --------------------------------- Component -------------------------------- */

export default function HomePage() {
  const supabase = getSupabaseClient();

  // dynamic panel height to account for sticky top navbar
  const [panelHeight, setPanelHeight] = useState<string>("calc(100vh - 120px)");

  // history
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);

  // branch / conversation state
  const [selectedConversation, setSelectedConversation] = useState<string | null>(null);
  const [selectedBranchPath, setSelectedBranchPath] = useState<string | null>(null);
  const [conversationFilter, setConversationFilter] = useState("");
  const [deletingConversation, setDeletingConversation] = useState<string | null>(null);

  // compose state
  const [action, setAction] = useState<"create" | "update">("create");
  const [parentBranch, setParentBranch] = useState("");
  const [branchName, setBranchName] = useState("");
  const [branchNameAutofilled, setBranchNameAutofilled] = useState(false);
  const [branchNameTouched, setBranchNameTouched] = useState(false);
  const [lastBranchSuggestion, setLastBranchSuggestion] = useState("");
  const [targetBranch, setTargetBranch] = useState("");
  const [model, setModel] = useState("gemini-2.0-flash-001");
  const [temperature, setTemperature] = useState(0.2);
  const [maxTokens, setMaxTokens] = useState(512);
  const [prompt, setPrompt] = useState("");
  const [context, setContext] = useState("");

  // results / errors
  const [result, setResult] = useState<RunResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // ---- NEW: merge feature state (preserved) ----
  const [mergeSource, setMergeSource] = useState("");
  const [mergeTarget, setMergeTarget] = useState("");
  const [mergeStrategy, setMergeStrategy] = useState<
    "merge" | "fast-forward" | "squash"
  >("merge");
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [mergeLoading, setMergeLoading] = useState(false);

  // dynamic height recalculation (preserve navbar search integration)
  useEffect(() => {
    const updatePanelHeight = () => {
      if (typeof window === "undefined") return;
      const header = document.querySelector(
        "header.navbar"
      ) as HTMLElement | null;
      const h = header?.getBoundingClientRect().height ?? 0;
      const extra = 24;
      setPanelHeight(`calc(100vh - ${Math.ceil(h + extra)}px)`);
    };
    updatePanelHeight();
    window.addEventListener("resize", updatePanelHeight);
    return () => window.removeEventListener("resize", updatePanelHeight);
  }, []);

  // listen for global top-navbar search events
  useEffect(() => {
    const onSearch = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setConversationFilter(String(detail || ""));
    };
    if (typeof window !== "undefined") {
      window.addEventListener("pb:conversation-search", onSearch as EventListener);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pb:conversation-search", onSearch as EventListener);
      }
    };
  }, []);

  // hide merged source subtrees from the left panel (preserved behavior)
  const mergedBranchPrefixes = useMemo(() => {
    const prefixes = new Set<string>();
    runs.forEach((run) => {
      const sourceRaw = run.mergeInfo?.sourceBranch;
      const source =
        typeof sourceRaw === "string" ? sourceRaw.trim() : undefined;
      if (source) prefixes.add(source);
    });
    return prefixes;
  }, [runs]);

  const activeRuns = useMemo(() => {
    if (mergedBranchPrefixes.size === 0) return runs;
    return runs.filter((run) => {
      const branch = run.branch ?? "";
      if (!branch) return true;
      for (const prefix of mergedBranchPrefixes) {
        if (branch === prefix || branch.startsWith(`${prefix}/`)) return false;
      }
      return true;
    });
  }, [runs, mergedBranchPrefixes]);

  // fetch history
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    setRunsLoading(true);
    setRunsError(null);
    (async () => {
      try {
        const { data, error } = await supabase
          .from("runs")
          .select("id, data, created_at")
          .order("created_at", { ascending: false })
          .limit(200);
        if (cancelled) return;
        if (error) throw new Error(error.message);
        const rows = (data ?? []) as RunRow[];
        const mapped = rows.map((row) => {
          const payload = row.data ?? ({} as RunRecord);
          return {
            ...payload,
            id: payload?.id || row.id,
            branch: payload?.branch || payload?.id || row.id,
            createdAt: payload?.createdAt || row.created_at,
          } as RunRecord;
        });
        mapped.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setRuns(mapped);
      } catch (e: unknown) {
        if (cancelled) return;
        const message = e instanceof Error ? e.message : String(e);
        setRunsError(message);
      } finally {
        if (!cancelled) setRunsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  // conversations from ACTIVE runs (i.e., after merge filtering)
  const conversations: ConversationSummary[] = useMemo(() => {
    const map = new Map<string, RunRecord[]>();
    activeRuns.forEach((run) => {
      if (!run.branch) return;
      const root = run.branch.split("/")[0] || run.branch;
      if (!map.has(root)) map.set(root, []);
      map.get(root)!.push(run);
    });
    return Array.from(map.entries())
      .map(([name, items]) => {
        const uniqueBranches = new Set(items.map((i) => i.branch));
        const lastRunAt = items.reduce((max, i) => {
          const t = new Date(i.createdAt).getTime();
          return Number.isNaN(t) ? max : Math.max(max, t);
        }, 0);
        return {
          name,
          runs: items,
          lastRunAt,
          totalBranches: uniqueBranches.size,
          runCount: items.length,
        };
      })
      .sort(
        (a, b) =>
          (b.lastRunAt - a.lastRunAt) || a.name.localeCompare(b.name)
      );
  }, [activeRuns]);

  const conversationOptions = useMemo(() => {
    const term = conversationFilter.trim().toLowerCase();
    const names = conversations.map((c) => c.name);
    return term ? names.filter((n) => n.toLowerCase().includes(term)) : names;
  }, [conversations, conversationFilter]);

  // keep a valid selection
  useEffect(() => {
    if (!conversations.length) {
      setSelectedConversation(null);
      setSelectedBranchPath(null);
      setParentBranch("");
      setTargetBranch("");
      return;
    }
    if (!selectedConversation || !conversations.some((c) => c.name === selectedConversation)) {
      const next = conversations[0].name;
      setSelectedConversation(next);
      setSelectedBranchPath(next);
      setParentBranch(next);
      setTargetBranch(next);
    }
  }, [conversations, selectedConversation]);

  // trees & latest maps based on active runs
  const branchTree = useMemo(() => {
    if (!selectedConversation) return null;
    const relevant = activeRuns.filter(
      (r) =>
        r.branch === selectedConversation ||
        r.branch?.startsWith(`${selectedConversation}/`)
    );
    return buildBranchTree(selectedConversation, relevant);
  }, [activeRuns, selectedConversation]);

  const branchOptions = useMemo(
    () =>
      branchTree
        ? Array.from(new Set(flattenBranchPaths(branchTree))).sort()
        : [],
    [branchTree]
  );

  const selectedNode = useMemo(
    () =>
      branchTree
        ? findBranchNode(
            branchTree,
            selectedBranchPath ?? branchTree.fullPath
          )
        : null,
    [branchTree, selectedBranchPath]
  );

  const branchLatestRunMap = useMemo(() => {
    const m = new Map<string, RunRecord>();
    activeRuns.forEach((r) => {
      if (!r.branch) return;
      const prev = m.get(r.branch);
      const pt = prev ? new Date(prev.createdAt).getTime() : -Infinity;
      const rt = new Date(r.createdAt).getTime();
      if (!prev || rt > pt) m.set(r.branch, r);
    });
    return m;
  }, [activeRuns]);

  const selectedLatestRun = useMemo(
    () => (selectedNode ? branchLatestRunMap.get(selectedNode.fullPath) ?? null : null),
    [branchLatestRunMap, selectedNode]
  );

  const parentBranchLatestRun = useMemo(() => {
    if (action !== "create") return null;
    const parent = parentBranch.trim();
    if (!parent) return null;
    return branchLatestRunMap.get(parent) ?? null;
  }, [action, parentBranch, branchLatestRunMap]);

  // Suggest a name when creating
  useEffect(() => {
    if (action !== "create") {
      if (branchNameAutofilled) setBranchNameAutofilled(false);
      if (lastBranchSuggestion) setLastBranchSuggestion("");
      if (branchNameTouched) setBranchNameTouched(false);
      return;
    }

    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      if (branchNameAutofilled) setBranchNameAutofilled(false);
      if (lastBranchSuggestion) setLastBranchSuggestion("");
      return;
    }

    const suggestion = generateBranchSuggestion(trimmedPrompt, parentBranchLatestRun);
    if (suggestion && suggestion !== lastBranchSuggestion) {
      setLastBranchSuggestion(suggestion);
    }

    if (!branchNameTouched && !branchName.trim() && suggestion) {
      setBranchName(suggestion);
      setBranchNameAutofilled(true);
    }
  }, [
    action,
    prompt,
    parentBranchLatestRun,
    branchName,
    branchNameTouched,
    branchNameAutofilled,
    lastBranchSuggestion,
  ]);

  useEffect(() => {
    setBranchNameTouched(false);
    setBranchNameAutofilled(false);
  }, [parentBranch]);

  // inherit context when switching branches / action
  useEffect(() => {
    const source =
      action === "update"
        ? targetBranch || selectedBranchPath || ""
        : parentBranch || selectedBranchPath || "";
    if (!source) {
      setContext("");
      return;
    }
    const latest = branchLatestRunMap.get(source);
    if (!latest) {
      setContext("");
      return;
    }
    setContext(buildInheritedContext(latest, { includeCurrentDetails: true }));
  }, [
    action,
    parentBranch,
    targetBranch,
    selectedBranchPath,
    branchLatestRunMap,
  ]);

  // filtered conversations (for left panel list, if you add one later)
  const canRun = useMemo(() => {
    const hasPrompt = Boolean(prompt.trim());
    return action === "update"
      ? Boolean(targetBranch.trim() && hasPrompt)
      : Boolean(branchName.trim() && hasPrompt);
  }, [action, branchName, targetBranch, prompt]);

  // When switching to update mode, prefill target with current selection
  useEffect(() => {
    if (action === "update" && !targetBranch && selectedBranchPath) {
      setTargetBranch(selectedBranchPath);
    }
  }, [action, selectedBranchPath, targetBranch]);

  /* --------------------------------- Actions -------------------------------- */

  const onSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmedContext = context.trim();
      const trimmedPrompt = prompt.trim();
      const trimmedBranchName = branchName.trim();
      const trimmedParent = parentBranch.trim();
      const trimmedTarget = targetBranch.trim();
      const isUpdate = action === "update";
      if (isUpdate && !trimmedTarget) {
        setError("Select a branch to update.");
        return;
      }
      if (!isUpdate && !trimmedBranchName) {
        setError("Branch name is required.");
        return;
      }
      if (!trimmedPrompt) {
        setError("Prompt is required.");
        return;
      }
      const fullBranch = isUpdate
        ? trimmedTarget
        : trimmedParent
        ? `${trimmedParent}/${trimmedBranchName}`
        : trimmedBranchName;

      setError(null);
      setResult(null);
      setLoading(true);
      try {
        const res = await fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            branch: fullBranch,
            context: trimmedContext,
            prompt: trimmedPrompt,
            model,
            temperature,
            maxTokens,
          }),
        });
        const json = await res.json();
        if (!res.ok)
          throw new Error(
            json?.error && json?.details
              ? `${json.error}: ${json.details}`
              : json?.error || "Failed"
          );
        const runResponse = json as RunResponse;
        setResult(runResponse);

        setRuns((prev) => {
          const next = [
            runResponse.run,
            ...prev.filter((r) => r.id !== runResponse.run.id),
          ];
          return next.sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });

        const root =
          runResponse.run.branch.split("/")[0] || runResponse.run.branch;
        setSelectedConversation(root);
        setSelectedBranchPath(runResponse.run.branch);
        setParentBranch(runResponse.run.branch);
        setTargetBranch(runResponse.run.branch);
        setContext(runResponse.run.input.context);
        setBranchName("");
        setPrompt("");
        setBranchNameTouched(false);
        setBranchNameAutofilled(false);
        setLastBranchSuggestion("");
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [
      action,
      parentBranch,
      targetBranch,
      branchName,
      context,
      prompt,
      model,
      temperature,
      maxTokens,
    ]
  );

  const mergeSourceLatestRun = useMemo(() => {
    const branch = mergeSource.trim();
    if (!branch) return null;
    return branchLatestRunMap.get(branch) ?? null;
  }, [mergeSource, branchLatestRunMap]);

  const mergeTargetLatestRun = useMemo(() => {
    const branch = mergeTarget.trim();
    if (!branch) return null;
    return branchLatestRunMap.get(branch) ?? null;
  }, [mergeTarget, branchLatestRunMap]);

  const onMerge = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const source = mergeSource.trim();
      const target = mergeTarget.trim();
      if (!source || !target) {
        setMergeError("Select both a source and target branch.");
        return;
      }
      if (source === target) {
        setMergeError("Source and target branches must be different.");
        return;
      }

      setMergeError(null);
      setMergeLoading(true);
      try {
        const res = await fetch("/api/merge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceBranch: source,
            targetBranch: target,
            strategy: mergeStrategy,
          }),
        });
        const json = await res.json();
        if (!res.ok)
          throw new Error(
            json?.error && json?.details
              ? `${json.error}: ${json.details}`
              : json?.error || "Merge failed"
          );
        const mergeResponse = json as RunResponse;

        setRuns((prev) => {
          const next = [
            mergeResponse.run,
            ...prev.filter((r) => {
              if (r.id === mergeResponse.run.id) return false;
              const b = r.branch ?? "";
              if (!b) return true;
              // drop merged source subtree from active runs
              return !(b === source || b.startsWith(`${source}/`));
            }),
          ];
          return next.sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });

        const root =
          mergeResponse.run.branch.split("/")[0] || mergeResponse.run.branch;
        setSelectedConversation(root || null);
        setSelectedBranchPath(mergeResponse.run.branch);
        setParentBranch(mergeResponse.run.branch);
        setTargetBranch(mergeResponse.run.branch);
        setMergeTarget(mergeResponse.run.branch);
        setMergeSource("");
        setResult(mergeResponse);
      } catch (err: unknown) {
        setMergeError(err instanceof Error ? err.message : String(err));
      } finally {
        setMergeLoading(false);
      }
    },
    [mergeSource, mergeTarget, mergeStrategy]
  );

  const onSelectConversation = useCallback((name: string) => {
    setSelectedConversation(name);
    setSelectedBranchPath(name);
    setParentBranch(name);
    setTargetBranch(name);
    setBranchName("");
    setBranchNameTouched(false);
    setBranchNameAutofilled(false);
    setLastBranchSuggestion("");
  }, []);

  const onSelectBranch = useCallback((path: string) => {
    setSelectedBranchPath(path);
    setParentBranch(path);
    setTargetBranch(path);
    setBranchName("");
    setBranchNameTouched(false);
    setBranchNameAutofilled(false);
    setLastBranchSuggestion("");
  }, []);

  const handleBranchNameKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (!branchNameAutofilled) return;
      const shouldClear =
        e.key.length === 1 || e.key === "Backspace" || e.key === "Delete";
      if (!shouldClear) return;
      setBranchName("");
      setBranchNameAutofilled(false);
      setBranchNameTouched(true);
    },
    [branchNameAutofilled]
  );

  const handleDeleteConversation = useCallback(
    async (conversationName: string) => {
      const name = conversationName.trim();
      if (!name) return;
      const confirmed = window.confirm(
        `Delete conversation "${name}" and all of its branches? This cannot be undone.`
      );
      if (!confirmed) return;

      setRunsError(null);
      setDeletingConversation(name);
      try {
        const res = await fetch("/api/run", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversation: name }),
        });
        const isJson = res.headers
          .get("Content-Type")
          ?.includes("application/json");
        const payload = isJson ? await res.json() : null;
        if (!res.ok) {
          throw new Error(
            payload?.error && payload?.details
              ? `${payload.error}: ${payload.details}`
              : payload?.error || "Failed to delete conversation"
          );
        }

        const belongsToConversation = (branch: string | null | undefined) => {
          if (!branch) return false;
          const root = branch.split("/")[0] || branch;
          return root === name;
        };

        const shouldClearContext =
          belongsToConversation(selectedBranchPath) ||
          belongsToConversation(parentBranch) ||
          belongsToConversation(targetBranch);

        setRuns((prev) =>
          prev.filter((run) => !belongsToConversation(run.branch))
        );
        setSelectedConversation((prev) => (prev === name ? null : prev));
        setSelectedBranchPath((prev) =>
          belongsToConversation(prev) ? null : prev
        );
        setParentBranch((prev) =>
          belongsToConversation(prev) ? "" : prev
        );
        setTargetBranch((prev) =>
          belongsToConversation(prev) ? "" : prev
        );
        setMergeSource((prev) =>
          belongsToConversation(prev) ? "" : prev
        );
        setMergeTarget((prev) =>
          belongsToConversation(prev) ? "" : prev
        );
        setResult((prev) => {
          if (!prev) return prev;
          return belongsToConversation(prev.run.branch) ? null : prev;
        });
        if (shouldClearContext) {
          setContext("");
        }
        setBranchName("");
        setBranchNameAutofilled(false);
        setBranchNameTouched(false);
        setLastBranchSuggestion("");
      } catch (err) {
        setRunsError(err instanceof Error ? err.message : String(err));
      } finally {
        setDeletingConversation(null);
      }
    },
    [selectedBranchPath, parentBranch, targetBranch]
  );

  // keyboard: Cmd/Ctrl+Enter submits while in prompt field
  const onPromptKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !loading && canRun) {
      (e.target as HTMLTextAreaElement).form?.requestSubmit();
    }
  };

  const PANEL_H = panelHeight;

  /* -------------------------------- Render (3 columns) ------------------------------- */

  return (
    <Grid container spacing={2} columns={12}>
      {/* Panel 1: Branch Explorer */}
      <Grid item xs={12} md={4}>
        <Paper
          sx={{ p: 2, height: PANEL_H, display: "flex", flexDirection: "column" }}
        >
          <Typography variant="h6">Branch Explorer</Typography>
          <Typography variant="caption" color="text.secondary">
            Right-click a conversation to delete it.
          </Typography>

          <Stack direction="row" spacing={1} sx={{ mt: 1, mb: 1 }}>
            {selectedBranchPath && (
              <Chip label={selectedBranchPath} color="secondary" variant="outlined" />
            )}
            {selectedLatestRun && (
              <Chip
                variant="outlined"
                label={`${selectedLatestRun.model} · ${new Date(
                  selectedLatestRun.createdAt
                ).toLocaleString()}`}
              />
            )}
          </Stack>

          <FormControl size="small" sx={{ minWidth: 160, mb: 1 }}>
            <InputLabel id="conversation-select-label">Conversation</InputLabel>
            <MUISelect
              labelId="conversation-select-label"
              label="Conversation"
              value={selectedConversation ?? ""}
              onChange={(e) => onSelectConversation(String(e.target.value))}
            >
              {conversationOptions.map((name) => (
                <MenuItem key={name} value={name}>
                  {name}
                </MenuItem>
              ))}
            </MUISelect>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel id="branch-select-label">Quick select</InputLabel>
            <MUISelect
              labelId="branch-select-label"
              label="Quick select"
              value={selectedBranchPath ?? ""}
              onChange={(e) => onSelectBranch(String(e.target.value))}
            >
              {branchOptions.map((p) => (
                <MenuItem key={p} value={p}>
                  {p}
                </MenuItem>
              ))}
            </MUISelect>
          </FormControl>

          <Divider sx={{ my: 1 }} />

          <Box
            sx={{
              overflowY: "auto",
              flex: 1,
              p: 1,
              borderRadius: 1,
              border: "1px solid",
              borderColor: "divider",
              bgcolor: "background.default",
            }}
          >
            {runsLoading ? (
              <Typography variant="body2" color="text.secondary">
                Loading history…
              </Typography>
            ) : runsError ? (
              <Typography variant="body2" color="error">
                {runsError}
              </Typography>
            ) : !branchTree ? (
              <Typography variant="body2" color="text.secondary">
                No branches yet. Create your first root branch to begin.
              </Typography>
            ) : (
              <BranchTreeView
                node={branchTree}
                selected={selectedBranchPath}
                onSelect={onSelectBranch}
                depth={0}
                onDeleteConversation={handleDeleteConversation}
                deletingConversation={deletingConversation}
              />
            )}
          </Box>
        </Paper>
      </Grid>

      {/* Panel 2: Run a Prompt (+ Merge as collapsible section) */}
      <Grid item xs={12} md={4}>
        <Paper
          sx={{ p: 2, height: PANEL_H, display: "flex", flexDirection: "column" }}
        >
          <Typography variant="h6" gutterBottom>
            Run a Prompt
          </Typography>

          <Box
            component="form"
            onSubmit={onSubmit}
            sx={{
              display: "flex",
              flexDirection: "column",
              gap: 2,
              overflowY: "auto",
              pb: 1,
            }}
          >
            <Stack direction="row" spacing={1}>
              <MUIButton
                size="small"
                variant={action === "create" ? "contained" : "outlined"}
                onClick={() => setAction("create")}
              >
                Create
              </MUIButton>
              <MUIButton
                size="small"
                variant={action === "update" ? "contained" : "outlined"}
                onClick={() => setAction("update")}
              >
                Update
              </MUIButton>
            </Stack>

            {action === "create" ? (
              <>
                <FormControl fullWidth size="small">
                  <InputLabel id="parent-branch-label">Parent branch</InputLabel>
                  <MUISelect
                    labelId="parent-branch-label"
                    label="Parent branch"
                    value={parentBranch}
                    onChange={(e) => setParentBranch(String(e.target.value))}
                  >
                    <MenuItem value="">New root (no parent)</MenuItem>
                    {branchOptions.map((p) => (
                      <MenuItem key={p} value={p}>
                        {p}
                      </MenuItem>
                    ))}
                  </MUISelect>
                </FormControl>

                <TextField
                  size="small"
                  label="Branch name"
                  value={branchName}
                  onChange={(e) => {
                    setBranchNameTouched(true);
                    setBranchNameAutofilled(false);
                    setBranchName(e.target.value);
                  }}
                  onKeyDown={handleBranchNameKeyDown}
                  placeholder={
                    branchNameAutofilled
                      ? undefined
                      : lastBranchSuggestion || "e.g. onboarding-welcome"
                  }
                  helperText={
                    branchNameAutofilled
                      ? "Suggestion applied. Start typing to replace."
                      : !branchName.trim() && lastBranchSuggestion
                      ? `Suggestion: ${lastBranchSuggestion}`
                      : undefined
                  }
                  required={action === "create"}
                />
              </>
            ) : (
              <FormControl fullWidth size="small">
                <InputLabel id="target-branch-label">Branch to update</InputLabel>
                <MUISelect
                  labelId="target-branch-label"
                  label="Branch to update"
                  value={targetBranch}
                  onChange={(e) => setTargetBranch(String(e.target.value))}
                >
                  <MenuItem value="">Select a branch</MenuItem>
                  {branchOptions.map((p) => (
                    <MenuItem key={p} value={p}>
                      {p}
                    </MenuItem>
                  ))}
                </MUISelect>
              </FormControl>
            )}

            <FormControl fullWidth size="small">
              <InputLabel id="model-label">Model</InputLabel>
              <MUISelect
                labelId="model-label"
                label="Model"
                value={model}
                onChange={(e) => setModel(String(e.target.value))}
              >
                <MenuItem value="gemini-2.0-flash-001">gemini-2.0-flash-001</MenuItem>
                <MenuItem value="gemini-1.5-pro-001">gemini-1.5-pro-001</MenuItem>
                <MenuItem value="gemini-1.5-flash-8b-001">
                  gemini-1.5-flash-8b-001
                </MenuItem>
              </MUISelect>
            </FormControl>

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <TextField
                type="number"
                size="small"
                label="Temperature"
                inputProps={{ step: 0.1, min: 0, max: 2 }}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                fullWidth
              />
              <TextField
                type="number"
                size="small"
                label="Max tokens"
                inputProps={{ min: 1, max: 128000 }}
                value={maxTokens}
                onChange={(e) => setMaxTokens(Number(e.target.value))}
                fullWidth
              />
            </Stack>

            <TextField
              label="Prompt"
              multiline
              minRows={6}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={onPromptKeyDown}
              placeholder="Your instruction or task"
              required
            />

            <TextField
              label="Context (auto-inherited; editable)"
              multiline
              minRows={4}
              value={context}
              onChange={(e) => setContext(e.target.value)}
            />

            {error && (
              <Paper sx={{ p: 1.5, bgcolor: "error.light" }}>
                <Typography variant="body2" color="#141A20">
                  {error}
                </Typography>
              </Paper>
            )}

            <MUIButton
              type="submit"
              variant="contained"
              disabled={!supabase || !canRun || loading}
            >
              {loading ? "Running…" : "Run Prompt"}
            </MUIButton>
          </Box>
        </Paper>
      </Grid>

      {/* Panel 3: Result */}
      <Grid item xs={12} md={4}>
        <Paper
          sx={{ p: 2, height: PANEL_H, display: "flex", flexDirection: "column" }}
        >
          <Typography variant="h6" gutterBottom>
            Result
          </Typography>
          <Box sx={{ overflowY: "auto", flex: 1 }}>
            {!result ? (
              <Typography variant="body2" color="text.secondary">
                Run a prompt to see output.
              </Typography>
            ) : (
              <Stack spacing={1}>
                <Stack direction="row" spacing={1}>
                  <Chip label={result.run.branch} />
                  <Chip label={result.run.model} />
                  <Chip label={`${Math.round(result.run.metrics.latencyMs)} ms`} />
                </Stack>
                <CodeBlock content={result.fullOutput || ""} />
              </Stack>
            )}

            {/* Merge Branches moved into Result panel */}
            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Merge branches
            </Typography>

            <Box
              component="form"
              onSubmit={onMerge}
              sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}
            >
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <FormControl fullWidth size="small">
                  <InputLabel id="merge-source-label">Source</InputLabel>
                  <MUISelect
                    labelId="merge-source-label"
                    label="Source"
                    value={mergeSource}
                    onChange={(e) => setMergeSource(String(e.target.value))}
                  >
                    <MenuItem value="">Select source</MenuItem>
                    {branchOptions.map((p) => (
                      <MenuItem key={p} value={p}>
                        {p}
                      </MenuItem>
                    ))}
                  </MUISelect>
                </FormControl>

                <FormControl fullWidth size="small">
                  <InputLabel id="merge-target-label">Target</InputLabel>
                  <MUISelect
                    labelId="merge-target-label"
                    label="Target"
                    value={mergeTarget}
                    onChange={(e) => setMergeTarget(String(e.target.value))}
                  >
                    <MenuItem value="">Select target</MenuItem>
                    {branchOptions.map((p) => (
                      <MenuItem key={p} value={p}>
                        {p}
                      </MenuItem>
                    ))}
                  </MUISelect>
                </FormControl>
              </Stack>

              <FormControl fullWidth size="small">
                <InputLabel id="merge-strategy-label">Strategy</InputLabel>
                <MUISelect
                  labelId="merge-strategy-label"
                  label="Strategy"
                  value={mergeStrategy}
                  onChange={(e) =>
                    setMergeStrategy(e.target.value as typeof mergeStrategy)
                  }
                >
                  <MenuItem value="merge">Merge (default)</MenuItem>
                  <MenuItem value="fast-forward">Fast-forward</MenuItem>
                  <MenuItem value="squash">Squash</MenuItem>
                </MUISelect>
              </FormControl>

              {/* Previews (compact) */}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Paper sx={{ p: 1, flex: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Source snapshot
                  </Typography>
                  <Box
                    sx={{
                      mt: 0.5,
                      maxHeight: 120,
                      overflow: "auto",
                      fontFamily: "monospace",
                      fontSize: 12,
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {mergeSource
                      ? mergeSourceLatestRun
                        ? buildInheritedContext(mergeSourceLatestRun, {
                            includeCurrentDetails: true,
                          })
                        : "No runs for source."
                      : "Select a source branch."}
                  </Box>
                </Paper>
                <Paper sx={{ p: 1, flex: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Target snapshot
                  </Typography>
                  <Box
                    sx={{
                      mt: 0.5,
                      maxHeight: 120,
                      overflow: "auto",
                      fontFamily: "monospace",
                      fontSize: 12,
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {mergeTarget
                      ? mergeTargetLatestRun
                        ? buildInheritedContext(mergeTargetLatestRun, {
                            includeCurrentDetails: true,
                          })
                        : "No runs for target."
                      : "Select a target branch."}
                  </Box>
                </Paper>
              </Stack>

              {mergeError && (
                <Paper sx={{ p: 1.5, bgcolor: "error.light" }}>
                  <Typography variant="body2" color="#141A20">
                    {mergeError}
                  </Typography>
                </Paper>
              )}

              <MUIButton
                type="submit"
                variant="outlined"
                disabled={
                  !supabase ||
                  mergeLoading ||
                  !mergeSource.trim() ||
                  !mergeTarget.trim() ||
                  mergeSource.trim() === mergeTarget.trim()
                }
              >
                {mergeLoading ? "Merging…" : "Merge branches"}
              </MUIButton>
            </Box>
          </Box>
        </Paper>
      </Grid>
    </Grid>
  );
}

/* --------------------------- Branch tree (left) --------------------------- */

type BranchTreeViewProps = {
  node: BranchNode;
  selected: string | null;
  onSelect: (path: string) => void;
  depth: number;
  onDeleteConversation?: (name: string) => void;
  deletingConversation?: string | null;
};

function BranchTreeView({
  node,
  selected,
  onSelect,
  depth,
  onDeleteConversation,
  deletingConversation,
}: BranchTreeViewProps) {
  const isSelected = node.fullPath === selected;
  const isRoot = depth === 0;
  const isDeleting = isRoot && deletingConversation === node.fullPath;

  const handleContextMenu = (event: React.MouseEvent) => {
    if (!isRoot || !onDeleteConversation) return;
    event.preventDefault();
    onDeleteConversation(node.fullPath);
  };

  return (
    <Box key={node.fullPath}>
      <MUIButton
        onClick={() => onSelect(node.fullPath)}
        onContextMenu={handleContextMenu}
        disabled={isDeleting}
        variant={isSelected ? "contained" : "text"}
        size="small"
        sx={{
          justifyContent: "space-between",
          width: "100%",
          textTransform: "none",
          pl: depth * 2,
          mb: 0.5,
          cursor: isRoot ? "context-menu" : "pointer",
          opacity: isDeleting ? 0.6 : 1,
        }}
        title={isRoot ? "Right-click to delete this conversation" : undefined}
      >
        <Typography noWrap sx={{ flex: 1, textAlign: "left" }}>
          {isDeleting ? "Deleting…" : node.name}
        </Typography>
        {node.lastRunAt && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
            {formatRelativeTime(new Date(node.lastRunAt))}
          </Typography>
        )}
      </MUIButton>
      {node.children.map((child) => (
        <BranchTreeView
          key={child.fullPath}
          node={child}
          selected={selected}
          onSelect={onSelect}
          depth={depth + 1}
          onDeleteConversation={onDeleteConversation}
          deletingConversation={deletingConversation}
        />
      ))}
    </Box>
  );
}
