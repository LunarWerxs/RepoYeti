/**
 * ⭐ Agent Safety Rail dashboard routes: list pending MCP approvals, read one in full, and
 * approve/deny one. These are ordinary owner-facing HTTP routes (gated by the normal /api/* auth
 * middleware, same as every other route) — they are NOT the MCP gate itself (that's
 * src/mcp/core.ts's contextFor wrapping src/approvals.ts's requestApproval). This module only ever
 * reads or resolves an ALREADY-pending request, or reads the receipts past decisions left behind.
 */
import type { Hono } from "hono";
import { z } from "zod";
import type { Deps } from "../deps.ts";
import { jsonError } from "../../contract.ts";
import { parseBody } from "../../schemas.ts";
import {
  type ApprovalOutcome,
  approvalGateEnabled,
  approve,
  consumeApproval,
  deny,
  getApprovalWebhookUrl,
  listPending,
  listReceipts,
  pendingRequest,
  requestApproval,
  requestWebhookVerdict,
  summarizeArgs,
} from "../../approvals.ts";

export const ApprovalWaitSchema = z.object({
  tool: z.string().trim().min(1),
  repo: z.string().nullable().optional(),
  args: z.record(z.string(), z.unknown()).optional(),
  argsSummary: z.string().optional(),
  rewritable: z.array(z.string()).optional(),
});

export function register(app: Hono, _deps: Deps): void {
  app.get("/api/approvals", (c) => c.json({ approvals: listPending() }));

  // The signed decision ledger: every approve/deny/timeout with the digest of the exact
  // {tool, args} it decided on, whether the gate used or refused it (and why), and whether the
  // signature still verifies. Registered before /:id so "receipts" is never read as an id.
  app.get("/api/approvals/receipts", (c) => {
    const limit = Number(c.req.query("limit") ?? 100);
    return c.json({ receipts: listReceipts(limit) });
  });

  // Brokered approval wait for separate-process transports (e.g. `repoyeti mcp` over stdio).
  // Runs behind /api/* loopback + auth guards, honors daemon policy/webhook settings, awaits the
  // dashboard verdict (cancelling cleanly on client disconnect), consumes the single-use SQLite
  // receipt in the daemon, and returns { ok: true, outcome, args?, reason? }.
  // Registered before /:id so "wait" is never read as an id.
  app.post("/api/approvals/wait", async (c) => {
    const p = await parseBody(c, ApprovalWaitSchema);
    if (!p.ok) return p.res;

    const { tool } = p.data;
    const args = p.data.args ?? {};
    const repo = typeof p.data.repo === "string" && p.data.repo.trim() !== "" ? p.data.repo.trim() : null;

    if (!approvalGateEnabled()) {
      return c.json({ ok: true as const, outcome: "approved" as const, args });
    }

    const webhookUrl = getApprovalWebhookUrl();
    if (webhookUrl) {
      const rewritable = p.data.rewritable ?? Object.keys(args);
      const verdict = await requestWebhookVerdict(tool, repo, args, rewritable, webhookUrl);
      if (verdict.outcome === "denied") {
        return c.json({
          ok: true as const,
          outcome: "denied" as const,
          reason: `${tool} was denied by the approval webhook: ${verdict.reason} (request ${verdict.reqId})`,
        });
      }
      return c.json({ ok: true as const, outcome: "approved" as const, args: verdict.args });
    }

    const signal = c.req.raw.signal;
    if (signal?.aborted) {
      return c.json({ ok: true as const, outcome: "denied" as const, reason: `${tool} approval request aborted` });
    }

    const summary = p.data.argsSummary?.trim() ? p.data.argsSummary : summarizeArgs(args);
    const { id, result } = requestApproval(tool, repo, summary, undefined, args);

    let onAbort: (() => void) | undefined;
    const outcome = await (signal
      ? new Promise<ApprovalOutcome | "aborted">((resolve) => {
          if (signal.aborted) {
            resolve("aborted");
            return;
          }
          onAbort = () => resolve("aborted");
          signal.addEventListener("abort", onAbort, { once: true });
          void result.then((o) => resolve(o));
        })
      : result);
    if (onAbort && signal) signal.removeEventListener("abort", onAbort);

    if (outcome === "aborted") {
      // Client disconnected or timed out waiting: clean up the pending entry so listPending()
      // never leaks orphaned entries.
      deny(id);
      return c.json({ ok: true as const, outcome: "denied" as const, reason: `${tool} approval request aborted` });
    }
    if (outcome === "denied") {
      return c.json({ ok: true as const, outcome: "denied" as const, reason: `${tool} was denied by owner` });
    }
    if (outcome === "timeout") {
      return c.json({ ok: true as const, outcome: "timeout" as const, reason: `${tool} approval timed out` });
    }

    const verdict = consumeApproval(id, tool, args);
    if (!verdict.ok) {
      return c.json({ ok: true as const, outcome: "denied" as const, reason: `${tool} approval refused: ${verdict.reason}` });
    }
    return c.json({ ok: true as const, outcome: "approved" as const, args });
  });

  // The full request behind one pending approval: tool + arguments, bounded and with
  // secret-looking fields hidden (approvals.ts boundedArgs). The list and SSE carry only an
  // 80-character summary; this is what the owner expands before deciding. 404 once resolved.
  app.get("/api/approvals/:id", (c) => {
    const id = c.req.param("id") ?? "";
    const entry = pendingRequest(id);
    if (!entry) return jsonError(c, "NOT_FOUND", "no pending approval with that id");
    return c.json(entry);
  });

  app.post("/api/approvals/:id/approve", (c) => {
    const id = c.req.param("id") ?? "";
    if (!approve(id)) return jsonError(c, "NOT_FOUND", "no pending approval with that id");
    return c.json({ ok: true });
  });

  app.post("/api/approvals/:id/deny", (c) => {
    const id = c.req.param("id") ?? "";
    if (!deny(id)) return jsonError(c, "NOT_FOUND", "no pending approval with that id");
    return c.json({ ok: true });
  });
}
