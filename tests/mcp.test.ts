import { test, expect } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { $ } from "bun";
import { handleRpc, contextFor } from "../src/mcp/core.ts";
import { serviceBackend } from "../src/mcp/adapter-service.ts";
import { daemonApprovalWebhookUrl, httpApprovalBroker, httpBackend } from "../src/mcp/adapter-http.ts";
import { runMcpStdio } from "../src/mcp/mcp-stdio.mjs";
import { processLine } from "../src/mcp/stdio.ts";
import { TOOLS } from "../src/mcp/tools.ts";
import { createApp } from "../src/http/app.ts";
import type { RepoYetiConfig } from "../src/config.ts";
import { clearAllPending, listPending } from "../src/approvals.ts";
import { mustUpsertRepo } from "./helpers/upsert.ts";
import { VERSION } from "../src/config.ts";
import { mkScratchDir } from "./helpers/scratch.ts";
import { useSuiteTimeout } from "./helpers/timeouts.ts";

// Real git subprocesses: 20s, not bun's 5s default, so `bun test` and `bun run test` agree.
useSuiteTimeout();

const backend = serviceBackend();

// ── protocol: initialize ──────────────────────────────────────────────────────────
test("initialize echoes protocolVersion and reports serverInfo.name 'repoyeti'", async () => {
  const res = (await handleRpc(
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } },
    backend,
  )) as { id: number; result: { protocolVersion: string; capabilities: object; serverInfo: { name: string; version: string } } };

  expect(res.id).toBe(1);
  expect(res.result.protocolVersion).toBe("2025-03-26");
  expect(res.result.capabilities).toEqual({ tools: {} });
  expect(res.result.serverInfo.name).toBe("repoyeti");
  expect(res.result.serverInfo.version).toBe(VERSION);
});

test("initialize falls back to the default protocolVersion when none is supplied", async () => {
  const res = (await handleRpc(
    { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
    backend,
  )) as { result: { protocolVersion: string } };
  expect(res.result.protocolVersion).toBe("2024-11-05");
});

test("ping returns an empty result", async () => {
  const res = (await handleRpc({ jsonrpc: "2.0", id: 7, method: "ping" }, backend)) as {
    id: number;
    result: object;
  };
  expect(res.id).toBe(7);
  expect(res.result).toEqual({});
});

// ── protocol: tools/list ────────────────────────────────────────────────────────────
test("tools/list returns the catalog including the key tools", async () => {
  const res = (await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, backend)) as {
    result: { tools: Array<{ name: string; description: string; inputSchema: object }> };
  };
  const names = res.result.tools.map((t) => t.name);
  for (const expected of [
    "list_repos",
    "repo_changes",
    "git_log",
    "git_commit",
    "list_branches",
    "drift",
    "list_collaborations",
    "collaboration_status",
    "collaboration_diff",
    "collaboration_commit_sync",
  ]) {
    expect(names).toContain(expected);
  }
  // Every advertised tool carries a description + a JSON-Schema inputSchema.
  for (const t of res.result.tools) {
    expect(typeof t.description).toBe("string");
    expect((t.inputSchema as { type: string }).type).toBe("object");
  }
  expect(res.result.tools.length).toBe(TOOLS.length);
});

test("collaboration MCP reads are read-only, while remote commit+sync uses the approval rail", () => {
  expect(TOOLS.find((tool) => tool.name === "list_collaborations")?.readOnly).toBe(true);
  expect(TOOLS.find((tool) => tool.name === "collaboration_status")?.readOnly).toBe(true);
  expect(TOOLS.find((tool) => tool.name === "collaboration_diff")?.readOnly).toBe(true);
  expect(TOOLS.find((tool) => tool.name === "collaboration_commit_sync")?.readOnly).toBe(false);
});

// ── protocol: tools/call (service backend against a seeded repo) ───────────────────────
test("tools/call list_repos returns content listing a seeded repo", async () => {
  const path = mkScratchDir("gm-mcp-list-");
  const id = mustUpsertRepo(path, "mcp-list-repo", "auto", false);

  const res = (await handleRpc(
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_repos", arguments: {} } },
    backend,
  )) as { result: { content: Array<{ type: string; text: string }>; isError?: boolean } };

  expect(res.result.isError).toBeUndefined();
  expect(res.result.content[0]!.type).toBe("text");
  const payload = JSON.parse(res.result.content[0]!.text) as { repos: Array<{ id: string; name: string }> };
  expect(payload.repos.some((r) => r.id === id && r.name === "mcp-list-repo")).toBe(true);
});

test("tools/call repo_status resolves a seeded repo by name", async () => {
  const path = mkScratchDir("gm-mcp-status-");
  mustUpsertRepo(path, "mcp-status-repo", "auto", false);

  const res = (await handleRpc(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "repo_status", arguments: { repo: "mcp-status-repo" } },
    },
    backend,
  )) as { result: { content: Array<{ text: string }>; isError?: boolean } };

  expect(res.result.isError).toBeUndefined();
  const payload = JSON.parse(res.result.content[0]!.text) as { name: string };
  expect(payload.name).toBe("mcp-status-repo");
});

test("tools/call repo_changes discovers dirty paths", async () => {
  const path = mkScratchDir("gm-mcp-changes-");
  await $`git -c init.defaultBranch=main init -q ${path}`.quiet();
  await $`git -C ${path} -c user.name=Seed -c user.email=s@s.io commit -q --allow-empty -m init`.quiet();
  writeFileSync(join(path, "new-file.txt"), "pending work\n");
  mustUpsertRepo(path, "mcp-changes-repo", "auto", false);

  const res = (await handleRpc(
    {
      jsonrpc: "2.0",
      id: 40,
      method: "tools/call",
      params: { name: "repo_changes", arguments: { repo: "mcp-changes-repo" } },
    },
    backend,
  )) as {
    result: {
      content: Array<{ text: string }>;
      isError?: boolean;
    };
  };

  expect(res.result.isError).toBeUndefined();
  const payload = JSON.parse(res.result.content[0]!.text) as { files: Array<{ path: string }> };
  expect(payload.files.map((file) => file.path)).toContain("new-file.txt");
});

test("tools/call with a missing required arg comes back as an error result (isError)", async () => {
  const res = (await handleRpc(
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "repo_status", arguments: {} } },
    backend,
  )) as { result: { content: Array<{ text: string }>; isError?: boolean } };
  expect(res.result.isError).toBe(true);
  expect(res.result.content[0]!.text).toContain("repo");
});

test("tools/call of an unknown tool → JSON-RPC error -32602", async () => {
  const res = (await handleRpc(
    { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "no_such_tool", arguments: {} } },
    backend,
  )) as { error?: { code: number; message: string } };
  expect(res.error?.code).toBe(-32602);
});

// ── protocol: error / notification handling ──────────────────────────────────────────
test("an unknown method → JSON-RPC error -32601", async () => {
  const res = (await handleRpc({ jsonrpc: "2.0", id: 9, method: "does/not/exist" }, backend)) as {
    error?: { code: number; message: string };
  };
  expect(res.error?.code).toBe(-32601);
  expect(res.error?.message).toBe("Method not found");
});

test("a notification (no id) yields no response (null)", async () => {
  const res = await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, backend);
  expect(res).toBeNull();
});

// ── stdio framing: two newline-delimited messages → two responses ──────────────────────
test("stdio framing: two newline-delimited messages produce two responses", async () => {
  const frame = (s: string): string[] => s.split("\n");
  const input =
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) +
    "\n" +
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize", params: {} }) +
    "\n";

  const outputs: string[] = [];
  for (const line of frame(input)) {
    if (line.trim() === "") continue;
    const out = await processLine(line);
    if (out !== null) outputs.push(out);
  }

  expect(outputs.length).toBe(2);
  const first = JSON.parse(outputs[0]!) as { id: number; result: object };
  const second = JSON.parse(outputs[1]!) as { id: number; result: { serverInfo: { name: string } } };
  expect(first.id).toBe(1);
  expect(first.result).toEqual({});
  expect(second.id).toBe(2);
  expect(second.result.serverInfo.name).toBe("repoyeti");
});

test("stdio processLine returns a -32700 parse error for malformed JSON", async () => {
  const out = await processLine("{ not json");
  expect(out).not.toBeNull();
  const res = JSON.parse(out!) as { error: { code: number } };
  expect(res.error.code).toBe(-32700);
});

// ── RY-001: stdio MCP approval rail against a live ephemeral daemon ──────────────────

async function seedDirtyRepo(prefix: string, name: string): Promise<{ id: string; path: string }> {
  const path = mkScratchDir(prefix);
  await $`git -c init.defaultBranch=main init -q ${path}`.quiet();
  writeFileSync(join(path, "seed.txt"), "base\n");
  await $`git -C ${path} -c user.name=Seed -c user.email=s@s.io add -A`.quiet();
  await $`git -C ${path} -c user.name=Seed -c user.email=s@s.io commit -q -m init`.quiet();
  writeFileSync(join(path, "change.txt"), "pending stdio change\n");
  const id = mustUpsertRepo(path, name, "auto", false);
  return { id, path };
}

async function withLiveDaemon(
  cfgOverrides: Partial<RepoYetiConfig>,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  clearAllPending();
  const cfg: RepoYetiConfig = {
    roots: [],
    port: 0,
    maxDepth: 6,
    maxRepos: 200,
    mcpApprovalGate: true,
    mcpApprovalWebhookUrl: undefined,
    ...cfgOverrides,
  };
  const app = createApp(cfg);
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", idleTimeout: 0, fetch: app.fetch });
  const baseUrl = `http://127.0.0.1:${server.port}`;
  const prevBase = process.env.REPOYETI_BASE_URL;
  const prevToken = process.env.REPOYETI_TOKEN;
  process.env.REPOYETI_BASE_URL = baseUrl;
  delete process.env.REPOYETI_TOKEN;
  try {
    await fn(baseUrl);
  } finally {
    clearAllPending();
    server.stop(true);
    if (prevBase === undefined) delete process.env.REPOYETI_BASE_URL;
    else process.env.REPOYETI_BASE_URL = prevBase;
    if (prevToken === undefined) delete process.env.REPOYETI_TOKEN;
    else process.env.REPOYETI_TOKEN = prevToken;
  }
}

async function waitForPendingApproval(
  baseUrl: string,
  tool: string,
  headers?: Record<string, string>,
): Promise<{ id: string; tool: string }> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${baseUrl}/api/approvals`, { headers });
    if (res.ok) {
      const body = (await res.json()) as { approvals: Array<{ id: string; tool: string }> };
      const match = body.approvals.find((a) => a.tool === tool);
      if (match) return match;
    }
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Timed out waiting for pending approval for ${tool}`);
}

test("stdio MCP git_commit surfaces in /api/approvals, unblocks on approve, and writes a verified SQLite receipt", async () => {
  const { path } = await seedDirtyRepo("gm-mcp-ry001-a-", "mcp-ry001-approve");
  await withLiveDaemon({}, async (baseUrl) => {
    const rpcPromise = processLine(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 101,
        method: "tools/call",
        params: { name: "git_commit", arguments: { repo: "mcp-ry001-approve", message: "stdio approved commit" } },
      }),
    );

    const pending = await waitForPendingApproval(baseUrl, "git_commit");
    const approveRes = await fetch(`${baseUrl}/api/approvals/${pending.id}/approve`, { method: "POST" });
    expect(approveRes.status).toBe(200);

    const raw = await rpcPromise;
    expect(raw).not.toBeNull();
    const rpc = JSON.parse(raw!) as { id: number; result: { isError?: boolean; content: Array<{ text: string }> } };
    expect(rpc.id).toBe(101);
    expect(rpc.result.isError).toBeUndefined();
    expect((await $`git -C ${path} log -1 --pretty=%s`.text()).trim()).toBe("stdio approved commit");

    const receiptsRes = await fetch(`${baseUrl}/api/approvals/receipts?limit=10`);
    expect(receiptsRes.status).toBe(200);
    const { receipts } = (await receiptsRes.json()) as {
      receipts: Array<{ id: string; tool: string; outcome: string; verified: string; consumedAt: number | null }>;
    };
    const receipt = receipts.find((r) => r.id === pending.id);
    expect(receipt).toMatchObject({
      id: pending.id,
      tool: "git_commit",
      outcome: "approved",
      verified: "ok",
    });
    expect(receipt!.consumedAt).not.toBeNull();
  });
});

test("stdio MCP executes mutating git_commit immediately when mcpApprovalGate is false", async () => {
  const { path } = await seedDirtyRepo("gm-mcp-ry001-b-", "mcp-ry001-gate-off");
  await withLiveDaemon({ mcpApprovalGate: false }, async () => {
    const raw = await processLine(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 102,
        method: "tools/call",
        params: { name: "git_commit", arguments: { repo: "mcp-ry001-gate-off", message: "stdio gate off commit" } },
      }),
    );
    expect(raw).not.toBeNull();
    const rpc = JSON.parse(raw!) as { result: { isError?: boolean } };
    expect(rpc.result.isError).toBeUndefined();
    expect(listPending()).toEqual([]);
    expect((await $`git -C ${path} log -1 --pretty=%s`.text()).trim()).toBe("stdio gate off commit");
  });
});

test("POST /api/approvals/wait cleans up listPending() when the client aborts/disconnects", async () => {
  await withLiveDaemon({}, async (baseUrl) => {
    const controller = new AbortController();
    const waitPromise = fetch(`${baseUrl}/api/approvals/wait`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tool: "git_commit", repo: "abort-repo", args: { repo: "abort-repo", message: "x" } }),
      signal: controller.signal,
    }).catch((err: unknown) => err);

    await waitForPendingApproval(baseUrl, "git_commit");
    controller.abort();
    await waitPromise;

    const deadline = Date.now() + 2_000;
    while (Date.now() < deadline && listPending().length > 0) {
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(listPending()).toEqual([]);
  });
});

test("stdio MCP honors Bearer auth (REPOYETI_TOKEN) on /api/approvals/wait when remote auth is enforced", async () => {
  const { path } = await seedDirtyRepo("gm-mcp-ry001-d-", "mcp-ry001-bearer");
  const authCfg: Partial<RepoYetiConfig> = {
    mode: "remote",
    oauth: {
      issuer: "https://accounts.connectionsapi.com",
      clientId: "test-client",
      redirectUri: "https://example.com/cb",
      ownerSub: "owner-1",
      ownerEmail: "owner@example.com",
    },
    apiToken: "ry001-bearer-secret",
  };
  await withLiveDaemon(authCfg, async (baseUrl) => {
    const unauthWait = await fetch(`${baseUrl}/api/approvals/wait`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tool: "git_commit", repo: "mcp-ry001-bearer", args: {} }),
    });
    expect(unauthWait.status).toBe(401);

    process.env.REPOYETI_TOKEN = "ry001-bearer-secret";
    const authHeaders = { authorization: "Bearer ry001-bearer-secret" };
    const rpcPromise = processLine(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 103,
        method: "tools/call",
        params: { name: "git_commit", arguments: { repo: "mcp-ry001-bearer", message: "bearer approved commit" } },
      }),
    );

    const pending = await waitForPendingApproval(baseUrl, "git_commit", authHeaders);
    const approveRes = await fetch(`${baseUrl}/api/approvals/${pending.id}/approve`, {
      method: "POST",
      headers: authHeaders,
    });
    expect(approveRes.status).toBe(200);

    const raw = await rpcPromise;
    const rpc = JSON.parse(raw!) as { result: { isError?: boolean } };
    expect(rpc.result.isError).toBeUndefined();
    expect((await $`git -C ${path} log -1 --pretty=%s`.text()).trim()).toBe("bearer approved commit");
  });
});

test("stdio MCP notifications/cancelled clears daemon listPending() immediately while git_commit awaits approval", async () => {
  const { path } = await seedDirtyRepo("gm-mcp-ry001-e-", "mcp-ry001-cancel");
  await withLiveDaemon({}, async (baseUrl) => {
    const input = new PassThrough();
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (chunk: Buffer | string) => chunks.push(chunk.toString()));

    const loop = runMcpStdio(contextFor(httpBackend(), daemonApprovalWebhookUrl, httpApprovalBroker), {
      input,
      output,
    });

    input.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 201,
        method: "tools/call",
        params: { name: "git_commit", arguments: { repo: "mcp-ry001-cancel", message: "cancelled commit" } },
      })}\n`,
    );

    const pending = await waitForPendingApproval(baseUrl, "git_commit");
    expect(pending.tool).toBe("git_commit");
    expect(listPending().length).toBe(1);

    input.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/cancelled",
        params: { requestId: 201, reason: "user cancelled" },
      })}\n`,
    );

    const deadline = Date.now() + 2_000;
    while (Date.now() < deadline && listPending().length > 0) {
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(listPending()).toEqual([]);

    input.end();
    await loop;

    const lines = chunks
      .join("")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    expect(lines.length).toBe(1);
    const rpc = JSON.parse(lines[0]!) as { id: number; result: { isError?: boolean } };
    expect(rpc.id).toBe(201);
    expect(rpc.result.isError).toBe(true);
    expect((await $`git -C ${path} log -1 --pretty=%s`.text()).trim()).toBe("init");
  });
});
