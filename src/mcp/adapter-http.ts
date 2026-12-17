/**
 * HTTP McpBackend: implements the backend by driving the ALREADY-RUNNING local daemon over its
 * loopback HTTP API (src/cli/client.ts). This is what the stdio MCP server uses — Claude
 * Desktop/Code/Cursor spawn `repoyeti mcp`, which proxies each tool call to the daemon.
 *
 * Like the CLI git verbs, it NEVER imports the in-process service/read/db/git-actions/vcs layers
 * (client.ts already obeys the CLI boundary). `resolveRepo` does id/name/basename resolution by
 * querying GET /api/repos; the daemon's existing /api/* auth gates the calls (open locally).
 * Response shapes mirror the read/service layers (only the fields we pass through).
 */
import { api, get, post, resolveRepo, type ApiError } from "../cli/client.ts";
import { APPROVAL_TIMEOUT_MAX_S } from "../approvals.ts";
import { buildTriageBriefing, type McpBackend, type LogOptions } from "./backend.ts";
import type { ApprovalBrokerRequest, ApprovalBrokerResult } from "./core.ts";

interface RepoView {
  id: string;
  name: string;
  absPath: string;
  vcs: string;
  /** Opted into the auto-commit timer (see src/db.ts RepoView) — needed by triageBriefing. */
  autoCommit?: boolean;
  status: {
    branch: string | null;
    detached: boolean;
    /** Additive exact HEAD identity (absent on older/non-Git daemon statuses). */
    headOid?: string | null;
    /** Opaque identity of History-visible refs (absent on older/non-Git daemons). */
    historyRefsHash?: string | null;
    dirty: number;
    ahead: number;
    behind: number;
    remote: string | null;
    error: string | null;
    /** Additive Conflict Concierge fields (src/read/status.ts) — see backend.ts TriageRepoInput. */
    conflicted?: boolean;
    gitOperation?: string | null;
  } | null;
}

/**
 * The daemon's approval-webhook URL (null = webhook mode off), read from GET /api/status.
 * WHY: `repoyeti mcp` is its own process, so its copy of approvals.ts never sees the URL the daemon
 * loaded from config or PUT /api/settings. Read per mutating call, so a settings change applies to
 * an agent session that is already running. A failed read throws, and the call does not run.
 */
export async function daemonApprovalWebhookUrl(): Promise<string | null> {
  const status = await get<{ mcpApprovalWebhookUrl?: string | null }>("/api/status");
  return typeof status.mcpApprovalWebhookUrl === "string" && status.mcpApprovalWebhookUrl !== ""
    ? status.mcpApprovalWebhookUrl
    : null;
}

/**
 * Approval broker for the separate-process stdio MCP server (`repoyeti mcp`).
 * Reads live daemon policy from GET /api/status (respecting `mcpApprovalGate: false`) and
 * otherwise delegates to `POST /api/approvals/wait` on the daemon so both webhook mode and
 * dashboard approvals run inside the daemon (keeping stdio stdout strictly JSON-RPC and
 * broadcasting SSE / writing SQLite receipts on the daemon).
 * Combines a fetch timeout strictly above `APPROVAL_TIMEOUT_MAX_S` with any caller `AbortSignal`.
 */
export async function httpApprovalBroker(req: ApprovalBrokerRequest): Promise<ApprovalBrokerResult> {
  if (req.signal?.aborted) {
    return { outcome: "denied", reason: `${req.tool} approval request aborted` };
  }
  const status = await api<{ mcpApprovalGate?: boolean; mcpApprovalWebhookUrl?: string | null }>("/api/status", {
    signal: req.signal,
  });
  if (status.mcpApprovalGate === false) {
    return { outcome: "approved", args: req.args };
  }
  const waitTimeoutMs = (APPROVAL_TIMEOUT_MAX_S + 60) * 1000;
  const timeoutSignal = AbortSignal.timeout(waitTimeoutMs);
  const signal = req.signal ? AbortSignal.any([timeoutSignal, req.signal]) : timeoutSignal;
  const { signal: _signal, ...payload } = req;
  return api<ApprovalBrokerResult>("/api/approvals/wait", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export function httpBackend(): McpBackend {
  return {
    async listRepos() {
      return get<{ repos: RepoView[] }>("/api/repos");
    },

    async repoStatus(idOrName) {
      const repo = await resolveRepo(idOrName);
      return {
        id: repo.id,
        name: repo.name,
        absPath: repo.absPath,
        vcs: repo.vcs,
        status: repo.status,
      };
    },

    async changes(idOrName) {
      const repo = await resolveRepo(idOrName);
      return get(`/api/repos/${repo.id}/changes`);
    },

    async log(idOrName, opts?: LogOptions) {
      const repo = await resolveRepo(idOrName);
      const params = new URLSearchParams();
      if (opts?.limit != null && Number.isFinite(opts.limit) && opts.limit > 0) {
        params.set("limit", String(Math.floor(opts.limit)));
      }
      if (opts?.merges === "only" || opts?.merges === "exclude") params.set("merges", opts.merges);
      const qs = params.toString();
      return get(`/api/repos/${repo.id}/log${qs ? `?${qs}` : ""}`);
    },

    async branches(idOrName) {
      const repo = await resolveRepo(idOrName);
      return get(`/api/repos/${repo.id}/branches`);
    },

    async diff(idOrName, path) {
      const repo = await resolveRepo(idOrName);
      return get(`/api/repos/${repo.id}/diff?path=${encodeURIComponent(path)}`);
    },

    async commit(idOrName, message, amend = false) {
      const repo = await resolveRepo(idOrName);
      return post(`/api/repos/${repo.id}/commit`, { message, amend });
    },

    async createBranch(idOrName, name, switchTo = true) {
      const repo = await resolveRepo(idOrName);
      return post(`/api/repos/${repo.id}/branch`, { name, switch: switchTo });
    },

    async checkout(idOrName, branch) {
      const repo = await resolveRepo(idOrName);
      return post(`/api/repos/${repo.id}/checkout`, { branch });
    },

    async push(idOrName) {
      const repo = await resolveRepo(idOrName);
      return post(`/api/repos/${repo.id}/push`, {});
    },

    async pull(idOrName) {
      const repo = await resolveRepo(idOrName);
      return post(`/api/repos/${repo.id}/pull`, {});
    },

    async fetch(idOrName) {
      const repo = await resolveRepo(idOrName);
      return post(`/api/repos/${repo.id}/fetch`, {});
    },

    async listStashes(idOrName) {
      const repo = await resolveRepo(idOrName);
      return get(`/api/repos/${repo.id}/stashes`);
    },

    async search(idOrName, query) {
      const repo = await resolveRepo(idOrName);
      return get(`/api/repos/${repo.id}/search?q=${encodeURIComponent(query)}`);
    },

    async fixupBase(idOrName, paths) {
      const repo = await resolveRepo(idOrName);
      const params = new URLSearchParams();
      for (const p of paths ?? []) params.append("path", p);
      const qs = params.toString();
      return get(`/api/repos/${repo.id}/fixup-base${qs ? `?${qs}` : ""}`);
    },

    async drift() {
      const { repos } = await get<{ repos: RepoView[] }>("/api/repos");
      const drifted = repos.filter(
        (r) => (r.status?.ahead ?? 0) > 0 || (r.status?.behind ?? 0) > 0,
      );
      return { repos: drifted };
    },

    async triageBriefing() {
      const { repos } = await get<{ repos: RepoView[] }>("/api/repos");
      return buildTriageBriefing(repos);
    },

    async listCollaborations() {
      const [accepted, incoming] = await Promise.all([
        get<{ links: unknown[] }>("/api/collaboration-links"),
        get<{ snapshots: unknown[] }>("/api/collaborations"),
      ]);
      return {
        sharedWithMe: accepted.links,
        collaboratingWithMe: incoming.snapshots,
      };
    },

    async collaborationStatus(idOrName) {
      return get(
        `/api/collaboration-links/${encodeURIComponent(idOrName)}/status`,
      );
    },

    async collaborationDiff(idOrName, path) {
      return get(
        `/api/collaboration-links/${encodeURIComponent(idOrName)}/diff?path=${encodeURIComponent(path)}`,
      );
    },

    async collaborationCommitSync(idOrName, message) {
      return post(
        `/api/collaboration-links/${encodeURIComponent(idOrName)}/commit-sync`,
        { message },
      );
    },
  };
}

// `ApiError` is re-exported as a type only so callers can narrow without re-importing client.ts.
export type { ApiError };
