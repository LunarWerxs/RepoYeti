/**
 * Machine-readable OpenAPI 3.1 surface for the RepoYeti daemon.
 *
 * Agents (and humans) need one authoritative description of the HTTP API. Rather than hand-maintain
 * a separate spec that drifts from the routes, this module DERIVES the document from Hono's live
 * routing table (`app.routes`) at request time, and enriches each route with a curated summary and
 * — for mutating routes — the very same Zod request schema the handler parses (converted via
 * `z.toJSONSchema`). A drift guard test asserts every real /api/* route appears here, so a new route
 * can't ship without a spec entry.
 *
 * Dependency-light: only `zod` (already a dep) plus the contract/config/schema layers. It deliberately
 * does NOT import the git/service layers — the boundary guard (scripts/check-boundaries.ts) forbids it.
 */
import type { Hono } from "hono";
import { z } from "zod";
import { VERSION } from "../config.ts";
import {
  CommitSchema,
  CommitSelectedSchema,
  SmartCommitSchema,
  CheckoutSchema,
  CreateBranchSchema,
  DeleteBranchSchema,
  UndoRunSchema,
  StashSaveSchema,
  StashRefSchema,
  DiscardSchema,
  StageSchema,
  TagCreateSchema,
  TagPushSchema,
  RemoteSetSchema,
  RemoteDeleteSchema,
  CloneSchema,
  ReorderSchema,
  RootPathSchema,
  ServerAddSchema,
  ServerCloneSchema,
  BuzzSettingsSchema,
  BuzzCommunitySchema,
  BuzzPreflightSchema,
  IdentityCreateSchema,
  IdentityUpdateSchema,
  AssignIdentitySchema,
  IdentityRulesSchema,
  AccountSwitchSchema,
  AccountIdentitySchema,
  TunnelSettingsSchema,
  RelaySettingsSchema,
  ArtifactsSettingsSchema,
  ConnectSchema,
  AiSettingsSchema,
  ProviderUpdateSchema,
  CommitMessageSchema,
  CommitPlanSchema,
  ConflictApplySchema,
  ConflictSideSchema,
  ConflictResolveSchema,
  ShareCreateSchema,
  CollaborationInspectSchema,
  CollaborationJoinSchema,
  CollaborationCommitSyncSchema,
  AutomationCancelSchema,
} from "../schemas.ts";
import {
  ErrorResponse,
  ActionResponse,
  HealthResponse,
  OpenApiDocResponse,
  RepoListResponse,
  RootsResponse,
  RootsChangedResponse,
  ScanStateResponse,
  ScanStartResponse,
  CancelResponse,
  FetchAllStateResponse,
  TokenStateResponse,
  ArtifactsStateResponse,
  BranchListResponse,
  StashListResponse,
  TagListResponse,
  ApprovalWaitResponse,
} from "./response-schemas.ts";
import { ApprovalWaitSchema } from "./routes/approvals.ts";

/** One curated entry per route, keyed by `"<METHOD> <hono-path>"` exactly as Hono registers it. */
interface RouteMeta {
  summary: string;
  /** The Zod schema the handler parses for this route's JSON body (mutating routes only). */
  body?: z.ZodType;
  /**
   * The shape of this route's 2xx JSON body. Documented in the spec AND enforced on every real
   * response under REPOYETI_RESPONSE_CHECK=1 (see response-check.ts), so it cannot quietly rot.
   */
  response?: z.ZodType;
  tags?: string[];
  /** Query-string parameters the handler reads (e.g. ?limit, ?path, ?merges). */
  query?: Array<{ name: string; description?: string; required?: boolean; enum?: string[] }>;
}

/**
 * The route registry. Keys mirror Hono's `app.routes` entries verbatim (path params as `:id`,
 * `:hash`, `:provider`). Every /api/* and /oauth/* route the app registers has an entry; the doc
 * builder still emits a generic operation for any route missing here, so the spec is never partial.
 */
export const META: Record<string, RouteMeta> = {
  // ── health / status ──────────────────────────────────────────────────────────
  "GET /api/health": { summary: "Liveness probe (service name + version).", response: HealthResponse, tags: ["system"] },
  "GET /api/status": {
    summary: "Runtime status: access mode, tunnel URL, and owner UI settings.",
    tags: ["system"],
  },
  "POST /api/shutdown": { summary: "Cleanly stop the local daemon.", tags: ["system"] },
  "PUT /api/settings": { summary: "Update owner UI settings (diff-stats, remote editing, sync).", tags: ["system"] },
  "POST /api/portable-window": { summary: "Open this daemon's UI in a chromeless Chromium app window instead of a browser tab.", tags: ["system"] },
  "GET /api/updates": { summary: "Check the configured public Git remote for a source update.", tags: ["system"] },
  "POST /api/updates/apply": { summary: "Apply an available source update with git pull --ff-only, then rebuild the web UI.", tags: ["system"] },
  "POST /api/updates/restart": { summary: "Relaunch the daemon so an installed update takes over. 409 BUSY while work is in flight.", tags: ["system"] },
  "GET /api/openapi.json": { summary: "This OpenAPI 3.1 document (public, unauthenticated).", response: OpenApiDocResponse, tags: ["system"] },

  // ── grouped operational-error history (next to /api/status above) ────────────
  "GET /api/errors": {
    summary: "Grouped history of failed mutating VCS actions (fingerprinted by repo+op+code, with an occurrence count).",
    tags: ["system"],
  },
  "POST /api/errors/:fingerprint/mute": {
    summary: "Mute or unmute one error group (keeps its history; body: { muted?: boolean }, default true).",
    tags: ["system"],
  },
  "DELETE /api/errors/:fingerprint": {
    summary: "Dismiss one error group outright; a later matching failure starts a fresh row.",
    tags: ["system"],
  },

  // ── auth ──────────────────────────────────────────────────────────────────────
  "GET /api/auth/status": { summary: "Auth state: whether sign-in is enforced and who is signed in.", tags: ["auth"] },
  "GET /api/auth/me": { summary: "The signed-in owner's subject + email (nulls when local).", tags: ["auth"] },
  "POST /api/auth/logout": { summary: "Clear this device's session cookie.", tags: ["auth"] },
  "POST /api/auth/logout-all": { summary: "Sign out everywhere by rotating the signing key.", tags: ["auth"] },
  "POST /api/auth/continue-local": { summary: "Grant a loopback-only bypass (refused over the tunnel).", tags: ["auth"] },
  "POST /api/auth/token": { summary: "Mint (or overwrite) the optional API Bearer token; returns the value ONCE (the only time it's returned).", tags: ["auth"] },
  "DELETE /api/auth/token": { summary: "Revoke the optional API Bearer token (back to OIDC-only).", tags: ["auth"] },
  "GET /api/auth/token": { summary: "Whether an API Bearer token is configured (never returns the value).", response: TokenStateResponse, tags: ["auth"] },
  "GET /oauth/login": { summary: "Begin the OIDC sign-in (PKCE) — redirects to the IdP.", tags: ["auth"] },
  "GET /oauth/finish": { summary: "OIDC completion via the redirect shim bounce.", tags: ["auth"] },
  "GET /oauth/callback": { summary: "OIDC completion via the loopback redirect.", tags: ["auth"] },

  // ── access mode / tunnel ────────────────────────────────────────────────────────
  "PUT /api/mode": { summary: "Flip local ↔ remote access (manages the Cloudflare tunnel).", tags: ["system"] },
  "PUT /api/tunnel": { summary: "Configure the stable named tunnel (hostname + connector token).", body: TunnelSettingsSchema, tags: ["system"] },
  "PUT /api/relay": { summary: "Turn the share-link relay on/off and choose which relay to use.", body: RelaySettingsSchema, tags: ["system"] },

  // ── Cloudflare Artifacts ────────────────────────────────────────────────────────
  "GET /api/artifacts": { summary: "Whether a Cloudflare API token for Artifacts remotes is saved (never returns the value).", response: ArtifactsStateResponse, tags: ["system"] },
  "PUT /api/artifacts": { summary: "Save or clear (\"\") the Cloudflare API token that mints Artifacts repo tokens. Write-only, kept in the OS keychain.", body: ArtifactsSettingsSchema, response: ArtifactsStateResponse, tags: ["system"] },

  // ── repos ─────────────────────────────────────────────────────────────────────
  "GET /api/repos": { summary: "List all known repositories.", response: RepoListResponse, tags: ["repos"] },
  "POST /api/repos/register": { summary: "Register an existing repository folder.", body: RootPathSchema, tags: ["repos"] },
  "POST /api/repos/create": { summary: "Create a new repository (git init) at a folder.", body: RootPathSchema, tags: ["repos"] },
  "POST /api/repos/clone": { summary: "Clone a remote git URL into a folder under a scan root.", body: CloneSchema, tags: ["repos"] },
  "POST /api/repos/reorder": { summary: "Persist a drag-to-reorder of the repo list.", body: ReorderSchema, tags: ["repos"] },
  "POST /api/repos/fetch-all": { summary: "Start a fetch of every repo that has a remote (fire-and-forget; progress over SSE).", tags: ["repos"] },
  "POST /api/repos/fetch-all/cancel": { summary: "Stop the in-flight fetch-all after the repository it is on.", response: CancelResponse, tags: ["repos"] },
  "GET /api/repos/fetch-all": { summary: "Live counters for the fetch-all in flight, or the last one (reconnect reconciliation).", response: FetchAllStateResponse, tags: ["repos"] },
  "POST /api/repos/:id/refresh": { summary: "Force a fresh status read of one repo.", tags: ["repos"] },

  // ── git actions ─────────────────────────────────────────────────────────────────
  "POST /api/repos/:id/fetch": { summary: "git fetch for one repo.", response: ActionResponse, tags: ["git"] },
  "POST /api/repos/:id/pull": { summary: "git pull (fast-forward) for one repo.", response: ActionResponse, tags: ["git"] },
  "POST /api/repos/:id/push": { summary: "git push for one repo.", response: ActionResponse, tags: ["git"] },
  "POST /api/repos/:id/commit": { summary: "Commit the working tree (optionally amend).", response: ActionResponse, body: CommitSchema, tags: ["git"] },
  "POST /api/repos/:id/commit-selected": { summary: "Commit only a selected subset of changed files.", response: ActionResponse, body: CommitSelectedSchema, tags: ["git"] },
  "POST /api/repos/:id/smart-commit": { summary: "Execute an owner-edited multi-commit plan.", response: ActionResponse, body: SmartCommitSchema, tags: ["git"] },

  // ── branches ──────────────────────────────────────────────────────────────────
  "GET /api/repos/:id/branches": { summary: "List a repo's branches.", response: BranchListResponse, tags: ["branches"] },
  "POST /api/repos/:id/checkout": { summary: "Switch to a branch.", response: ActionResponse, body: CheckoutSchema, tags: ["branches"] },
  "POST /api/repos/:id/branch": { summary: "Create a branch (optionally switch to it).", response: ActionResponse, body: CreateBranchSchema, tags: ["branches"] },
  "DELETE /api/repos/:id/branch": { summary: "Delete a branch.", response: ActionResponse, body: DeleteBranchSchema, tags: ["branches"] },
  "GET /api/repos/:id/undo": { summary: "Preview the reflog step an undo and a redo would take (git only).", tags: ["git"] },
  "POST /api/repos/:id/undo": {
    summary: "Undo the last git action from the reflog: switch back, or step the branch back with its changes kept (never reset --hard).",
    body: UndoRunSchema,
    tags: ["git"],
  },
  "POST /api/repos/:id/redo": { summary: "Redo the git action the last undo reversed.", body: UndoRunSchema, tags: ["git"] },

  // ── history ─────────────────────────────────────────────────────────────────────
  "GET /api/repos/:id/log": {
    summary: "Paginated commit history with ref, merge, and exact author filters.",
    tags: ["history"],
    query: [
      { name: "limit", description: "Max commits to return (page size, capped at 500)." },
      { name: "skip", description: "Commits to skip (pagination offset)." },
      { name: "merges", description: "Filter merge commits.", enum: ["only", "exclude"] },
      { name: "refs", description: "Refs to include.", enum: ["head", "local", "all"] },
      {
        name: "authorEmail",
        description: "Exact canonical author email (case-insensitive; takes precedence over name).",
      },
      {
        name: "authorName",
        description: "Exact canonical author name when no email is supplied (case-insensitive).",
      },
    ],
  },
  "GET /api/repos/:id/activity": {
    summary: "Bounded hourly, daily, or monthly commit, contributor, file, and line activity.",
    tags: ["history"],
    query: [
      { name: "refs", description: "Refs to include.", enum: ["head", "local", "all"] },
      {
        name: "scale",
        description: "Activity bucket scale (defaults to hourly).",
        enum: ["hourly", "daily", "monthly"],
      },
    ],
  },
  "GET /api/repos/:id/commit/:hash": { summary: "One commit's detail (changed files with per-file line counts; capped list + filesTotal).", tags: ["history"] },

  // ── stash ───────────────────────────────────────────────────────────────────────
  "GET /api/repos/:id/stashes": { summary: "List a repo's stashes.", response: StashListResponse, tags: ["stash"] },
  "POST /api/repos/:id/stash": { summary: "Stash the working tree (optional message).", response: ActionResponse, body: StashSaveSchema, tags: ["stash"] },
  "POST /api/repos/:id/stash/pop": { summary: "Pop a stash by index.", response: ActionResponse, body: StashRefSchema, tags: ["stash"] },
  "POST /api/repos/:id/stash/drop": { summary: "Drop a stash by index.", response: ActionResponse, body: StashRefSchema, tags: ["stash"] },

  // ── tags ───────────────────────────────────────────────────────────────────────
  "GET /api/repos/:id/tags": { summary: "List a repo's tags.", response: TagListResponse, tags: ["tags"] },
  "POST /api/repos/:id/tag": { summary: "Create a tag (annotated when a message is given; optional push).", response: ActionResponse, body: TagCreateSchema, tags: ["tags"] },
  "POST /api/repos/:id/tag/push": { summary: "Push an existing local tag to origin (the retry after a create whose push failed).", response: ActionResponse, body: TagPushSchema, tags: ["tags"] },

  // ── remotes ─────────────────────────────────────────────────────────────────────
  "POST /api/repos/:id/remote": { summary: "Set/add a remote URL (defaults to origin).", response: ActionResponse, body: RemoteSetSchema, tags: ["remotes"] },
  "DELETE /api/repos/:id/remote": { summary: "Remove a remote (defaults to origin).", response: ActionResponse, body: RemoteDeleteSchema, tags: ["remotes"] },

  // ── files / changes ──────────────────────────────────────────────────────────────
  "GET /api/repos/:id/changes": { summary: "List a repo's changed files.", tags: ["files"] },
  "GET /api/repos/:id/fixup-base": {
    summary: "Name the one unpushed commit each changed file fixes, by blame (read-only).",
    tags: ["files"],
    query: [{ name: "path", description: "Repo-relative changed path to check (repeatable); absent means every changed file." }],
  },
  "GET /api/repos/:id/tree": {
    summary: "List one directory level of a repo's working tree (?path= — absent means the root).",
    tags: ["files"],
  },
  "GET /api/repos/:id/tree-search": {
    summary:
      "Find paths anywhere in a repo's working tree (?q=; ?ignored=1 to include gitignored ones). Bounded by a cap + time budget.",
    tags: ["files"],
  },
  "GET /api/repos/:id/file": {
    summary: "Read one changed file's contents.",
    tags: ["files"],
    query: [
      { name: "path", description: "Repo-relative file path.", required: true },
      { name: "ref", description: "Which side to read.", enum: ["head", "work"] },
    ],
  },
  "PUT /api/repos/:id/file": {
    summary: "Save an edited file back to the working tree.",
    tags: ["files"],
    query: [{ name: "path", description: "Repo-relative file path.", required: true }],
  },
  "GET /api/repos/:id/search": {
    summary: "Search content across the repo's changed files.",
    tags: ["files"],
    query: [{ name: "q", description: "Search query.", required: true }],
  },
  // ── merge conflicts ──────────────────────────────────────────────────────────────
  // Three steps, kept as three routes so the write is always a separate, explicit act:
  // read → propose (POST /conflict-resolve, in the ai tag) → apply.
  "GET /api/repos/:id/conflicts": {
    summary: "List unmerged paths, each flagged with whether it can be resolved here.",
    tags: ["files"],
  },
  "GET /api/repos/:id/conflict": {
    summary: "Read one conflicted file, parsed into regions, with the hash apply requires.",
    tags: ["files"],
    query: [{ name: "path", description: "Repo-relative file path.", required: true }],
  },
  "POST /api/repos/:id/conflict-apply": {
    summary: "Write reviewed resolutions into a conflicted file. Never stages, so the path stays unmerged.",
    body: ConflictApplySchema,
    tags: ["files"],
  },
  "POST /api/repos/:id/conflict-side": {
    summary:
      "Keep one side of a conflict whole, including binary, oversized and delete/modify paths. Never stages.",
    body: ConflictSideSchema,
    tags: ["files"],
  },
  "POST /api/repos/:id/conflict-stage": {
    summary: "Stage a hand-resolved path, refusing while it still contains conflict markers.",
    body: StageSchema,
    tags: ["files"],
  },
  "GET /api/repos/:id/diff": {
    summary: "Both sides (HEAD + working) of a changed file.",
    tags: ["files"],
    query: [{ name: "path", description: "Repo-relative file path.", required: true }],
  },
  "POST /api/repos/:id/discard": { summary: "Discard one changed file's working-tree changes.", body: DiscardSchema, tags: ["files"] },
  "POST /api/repos/:id/stage": { summary: "Stage one changed file's working-tree change into the index.", body: StageSchema, tags: ["files"] },
  "GET /api/editors": { summary: "List detected \"Open with…\" editors + the effective default (loopback convenience).", tags: ["files"] },
  "POST /api/repos/:id/open": { summary: "Open a repo folder (and optional file, at an optional line/column) in an external editor; with no editor or saved default, prefers the one already running. Loopback-only (body: { editor?, path?, line?, column? }).", tags: ["files"] },

  // ── repo display flags / identity ──────────────────────────────────────────────────
  "POST /api/repos/:id/identity": { summary: "Assign (or clear) a commit identity for a repo.", body: AssignIdentitySchema, tags: ["repos"] },
  "POST /api/repos/:id/hidden": { summary: "Hide/unhide a repo from the dashboard.", tags: ["repos"] },
  "POST /api/repos/:id/pinned": { summary: "Pin/unpin a repo.", tags: ["repos"] },
  "POST /api/repos/:id/starred": { summary: "Star/unstar a repo.", tags: ["repos"] },
  "POST /api/repos/:id/auto-commit": { summary: "Opt a repo in/out of the auto-commit timer.", tags: ["repos"] },

  // ── scan roots ──────────────────────────────────────────────────────────────────
  "GET /api/roots": { summary: "List the discovery scan roots.", response: RootsResponse, tags: ["roots"] },
  "POST /api/roots": { summary: "Add a discovery scan root.", response: RootsChangedResponse, body: RootPathSchema, tags: ["roots"] },
  "DELETE /api/roots": { summary: "Remove a discovery scan root.", response: RootsChangedResponse, body: RootPathSchema, tags: ["roots"] },
  "POST /api/scan": { summary: "Rescan all configured scan roots for new repositories.", response: ScanStartResponse, tags: ["roots"] },
  "POST /api/scan/cancel": { summary: "Cancel the in-flight project scan.", response: CancelResponse, tags: ["roots"] },
  "GET /api/scan": { summary: "Whether a project scan is in flight right now (reconnect reconciliation).", response: ScanStateResponse, tags: ["roots"] },

  // ── lore servers ───────────────────────────────────────────────────────────────
  "GET /api/servers": { summary: "List registered Lore servers.", tags: ["servers"] },
  "POST /api/servers": { summary: "Register a Lore server (URL + display name).", body: ServerAddSchema, tags: ["servers"] },
  "DELETE /api/servers/:id": { summary: "Remove a registered Lore server.", tags: ["servers"] },
  "POST /api/servers/clone": { summary: "Clone a Lore repo from a server into a folder under a scan root.", body: ServerCloneSchema, tags: ["servers"] },

  // ── Buzz Git compatibility (experimental; owner-only) ────────────────────────
  "GET /api/buzz": { summary: "Read the non-secret Buzz configuration.", tags: ["buzz"] },
  "PUT /api/buzz": { summary: "Enable or disable experimental Buzz support.", body: BuzzSettingsSchema, tags: ["buzz"] },
  "POST /api/buzz/communities": { summary: "Save public metadata for a Buzz community.", body: BuzzCommunitySchema, tags: ["buzz"] },
  "DELETE /api/buzz/communities/:id": { summary: "Remove a saved Buzz community.", tags: ["buzz"] },
  "POST /api/buzz/preflight": { summary: "Run daemon-safe Git, helper, relay, and authentication checks.", body: BuzzPreflightSchema, tags: ["buzz"] },

  // ── identities ─────────────────────────────────────────────────────────────────
  "GET /api/identities": { summary: "List commit identities.", tags: ["identities"] },
  "GET /api/identities/detected": { summary: "Detect local Git/GitHub/SSH identity hints.", tags: ["identities"] },
  "POST /api/identities": { summary: "Create a commit identity.", body: IdentityCreateSchema, tags: ["identities"] },
  "PUT /api/identities/:id": { summary: "Update a commit identity.", body: IdentityUpdateSchema, tags: ["identities"] },
  "DELETE /api/identities/:id": { summary: "Delete a commit identity.", tags: ["identities"] },

  // ── ⭐ Identity Firewall — rules pinning a required identity to a repo-path glob ────────────
  "GET /api/identity-rules": {
    summary: "List Identity Firewall rules (path glob → required identity).",
    tags: ["identities"],
  },
  "PUT /api/identity-rules": {
    summary: "Replace the full Identity Firewall rule list.",
    body: IdentityRulesSchema,
    tags: ["identities"],
  },

  // ── GitHub (gh) accounts — machine-wide active account switcher ─────────────────────
  "GET /api/accounts": { summary: "List the machine's authenticated GitHub (gh) accounts + which is active.", tags: ["accounts"] },
  "POST /api/accounts/switch": { summary: "Switch the active GitHub (gh) account (and align the credential username pin).", body: AccountSwitchSchema, tags: ["accounts"] },
  "PUT /api/accounts/identity": { summary: "Link (or unlink) a GitHub account to a saved commit identity, applied on switch.", body: AccountIdentitySchema, tags: ["accounts"] },

  // ── AI (bring-your-own-key) ───────────────────────────────────────────────────────
  "GET /api/ai/catalog": { summary: "Static provider catalog (display metadata; no secrets).", tags: ["ai"] },
  "GET /api/ai/availability": { summary: "Guest-safe AI availability (no provider, model, or key details).", tags: ["ai"] },
  "GET /api/ai/settings": { summary: "Redacted AI settings (never includes a key).", tags: ["ai"] },
  "PUT /api/ai/settings": { summary: "Update commit style / default provider.", body: AiSettingsSchema, tags: ["ai"] },
  "POST /api/ai/providers/:provider/connect": { summary: "Connect a provider (validates the key, then saves it).", body: ConnectSchema, tags: ["ai"] },
  "GET /api/ai/providers/:provider/models": { summary: "Re-list models for a connected provider.", tags: ["ai"] },
  "PUT /api/ai/providers/:provider": { summary: "Set the selected model and/or mark this provider default.", body: ProviderUpdateSchema, tags: ["ai"] },
  "DELETE /api/ai/providers/:provider": { summary: "Remove a provider's stored key.", tags: ["ai"] },
  "POST /api/repos/:id/commit-message": { summary: "Draft a commit message from the repo's diff.", body: CommitMessageSchema, tags: ["ai"] },
  "POST /api/repos/:id/commit-plan": { summary: "Propose a multi-commit plan (read-only; commits nothing).", body: CommitPlanSchema, tags: ["ai"] },
  "POST /api/repos/:id/conflict-resolve": { summary: "Propose a merge resolution for one conflicted file (read-only; writes nothing). Owner-only.", body: ConflictResolveSchema, tags: ["ai"] },

  // ── events (SSE) — documented for completeness; not a JSON endpoint ───────────────
  "GET /api/events": { summary: "Server-Sent Events stream of live repo/settings updates.", tags: ["system"] },

  // ── MCP (Model Context Protocol) — AI agent tool access ────────────────────────────
  "POST /api/mcp": { summary: "MCP JSON-RPC endpoint (Streamable HTTP) — AI tool access.", tags: ["mcp"] },

  // ── share links — owner admin (the guest surface is policy'd in src/share/policy.ts) ────
  "GET /api/shares": { summary: "List the owner's live shares, including copyable URLs when retained.", tags: ["shares"] },
  "POST /api/shares": {
    summary: "Mint a share link; returns its token and retains it for the owner's Copy link action.",
    body: ShareCreateSchema,
    tags: ["shares"],
  },
  "DELETE /api/shares/:id": { summary: "Revoke a share link — effective on the guest's next request.", tags: ["shares"] },
  "GET /api/shares/:id/events": { summary: "Audit trail: what this link's holder did.", tags: ["shares"] },
  "GET /api/collaborations": {
    summary: "List fresh, end-to-end encrypted peer working-tree snapshots.",
    tags: ["collaboration"],
  },
  "POST /api/collaborations/inspect": {
    summary: "Inspect a collaborative invitation and list its scoped repositories.",
    body: CollaborationInspectSchema,
    tags: ["collaboration"],
  },
  "POST /api/collaborations": {
    summary: "Join a collaboration by mapping a local checkout to one shared repository.",
    body: CollaborationJoinSchema,
    tags: ["collaboration"],
  },
  "GET /api/collaboration-links": {
    summary: "List this installation's outbound collaboration mappings (without secrets).",
    tags: ["collaboration"],
  },
  "GET /api/repos/:id/collaboration-fingerprint": {
    summary: "Opaque changed-content fingerprint for collaboration inactivity checks.",
    tags: ["collaboration"],
  },
  "GET /api/collaboration-links/:id/status": {
    summary: "Read the mapped sharer's dirty state through an accepted collaboration.",
    tags: ["collaboration"],
  },
  "GET /api/collaboration-links/:id/diff": {
    summary: "Read one changed-file diff through an accepted collaboration.",
    query: [{ name: "path", description: "Repo-relative changed path.", required: true }],
    tags: ["collaboration"],
  },
  "POST /api/collaboration-links/:id/commit-sync": {
    summary: "Commit and sync a control-tier remote collaboration after ten unchanged minutes.",
    body: CollaborationCommitSyncSchema,
    tags: ["collaboration"],
  },
  "POST /api/collaborations/publish": {
    summary: "Publish all configured collaboration snapshots immediately.",
    tags: ["collaboration"],
  },
  "DELETE /api/collaborations/:id": {
    summary: "Stop publishing one collaboration mapping.",
    tags: ["collaboration"],
  },
  // GET /s/:token (redemption) is intentionally absent: buildOpenApiDoc only walks /api/* and
  // /oauth/*, so an entry here would never be emitted. It's documented in routes/shares.ts.

  // ── ⭐ Agent Safety Rail — pending MCP mutating-call approvals ──────────────────────
  "GET /api/approvals": { summary: "List MCP tool calls currently pending owner approve/deny.", tags: ["mcp"] },
  "GET /api/approvals/receipts": { summary: "Signed receipts of past MCP approval decisions: the digest of the exact tool call, who decided, whether it ran or was refused and why.", tags: ["mcp"] },
  "POST /api/approvals/wait": {
    summary: "Queue a mutating MCP tool call on the daemon's approval rail and wait for the verdict.",
    body: ApprovalWaitSchema,
    response: ApprovalWaitResponse,
    tags: ["mcp"],
  },
  "GET /api/approvals/:id": { summary: "One pending MCP call with its full request (arguments bounded, secret-looking fields hidden).", tags: ["mcp"] },
  "POST /api/approvals/:id/approve": { summary: "Approve a pending MCP mutating tool call.", tags: ["mcp"] },
  "POST /api/approvals/:id/deny": { summary: "Deny a pending MCP mutating tool call.", tags: ["mcp"] },

  // ── auto-commit incident review ──────────────────────────────────────────────
  "GET /api/auto-commit/incidents": {
    summary: "List auto-commit timer skips and sync failures the owner hasn't reviewed (or all, with ?unackedOnly=1).",
    tags: ["repos"],
    query: [
      { name: "unackedOnly", description: "Only rows not yet acknowledged (\"1\" to enable).", enum: ["1"] },
      { name: "limit", description: "Max rows to return (default 100, capped at 500)." },
    ],
  },
  "POST /api/auto-commit/incidents/:id/ack": {
    summary: "Mark one auto-commit incident reviewed.",
    tags: ["repos"],
  },

  // ── automation run history ───────────────────────────────────────────────────
  "GET /api/automation/runs": {
    summary: "Recent scheduled auto-commit and sync-check rounds, plus what is running right now.",
    tags: ["repos"],
    query: [
      { name: "kind", description: "Narrow to one loop.", enum: ["auto_commit", "sync_check"] },
      { name: "limit", description: "Max rows to return (default 50, capped at 300)." },
    ],
  },
  "GET /api/automation/runs/:id": {
    summary: "One automation round with a per-repository breakdown of what it did.",
    tags: ["repos"],
  },
  "POST /api/automation/cancel": {
    summary: "Stop an in-flight round after the repository it is on. Nothing already running is killed.",
    tags: ["repos"],
    body: AutomationCancelSchema,
  },

  // -- database health, snapshot and repair --------------------------------------
  "GET /api/db/verify": {
    summary: "Read-only database health: SQLite integrity, dangling keys, migration ledger, unparsable cache rows.",
    tags: ["system"],
  },
  "POST /api/db/backup": {
    summary: "Write a consistent SQLite snapshot beside the database. Never overwrites an existing one.",
    tags: ["system"],
  },
  "POST /api/db/repair-status-cache": {
    summary: "Clear cached repository statuses that no longer parse. Safe to repeat; the next refresh rewrites them.",
    tags: ["system"],
  },
};

/**
 * The declared schema for one real response, or null when the doc makes no claim about it.
 * A non-2xx answer is always the `default` ErrorResponse; a 2xx is whatever META declares. Keyed
 * like META (`"<METHOD> <hono-path>"`), so response-check.ts asks with the route Hono matched.
 * Only paths buildOpenApiDoc publishes are held to it: the collaborator ingress (/c/...) and the
 * share redemption (/s/...) sit outside the doc and keep their own deliberately terse bodies.
 */
export function declaredResponseSchema(method: string, honoPath: string, status: number): z.ZodType | null {
  if (!honoPath.startsWith("/api/") && !honoPath.startsWith("/oauth/")) return null;
  if (status < 200 || status >= 300) return ErrorResponse;
  return META[`${method} ${honoPath}`]?.response ?? null;
}

/** Hono path params (`:id`) → OpenAPI template params (`{id}`). */
function toOpenApiPath(honoPath: string): string {
  return honoPath.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

/** Extract `{name}` path-parameter names from an OpenAPI-style path. */
function pathParamNames(openApiPath: string): string[] {
  return [...openApiPath.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]!);
}

/** A short fallback summary for any route not curated in META, so the doc is always complete. */
function fallbackSummary(method: string, openApiPath: string): string {
  return `${method} ${openApiPath}`;
}

/** Builds one operation object (summary/responses/tags/parameters/requestBody) for a single
 *  (method, path) route entry. Pulled out of buildOpenApiDoc; same fields, same order. */
function buildOpenApiOperation(
  method: string,
  openApiPath: string,
  meta: RouteMeta | undefined,
  errorRef: string,
): Record<string, unknown> {
  const operation: Record<string, unknown> = {
    summary: meta?.summary ?? fallbackSummary(method, openApiPath),
    responses: {
      "200": meta?.response
        ? { description: "Success", content: { "application/json": { schema: z.toJSONSchema(meta.response) } } }
        : { description: "Success" },
      default: {
        description: "Error",
        content: { "application/json": { schema: { $ref: errorRef } } },
      },
    },
  };
  if (meta?.tags?.length) operation.tags = meta.tags;

  const parameters: Array<Record<string, unknown>> = pathParamNames(openApiPath).map((name) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  for (const q of meta?.query ?? []) {
    parameters.push({
      name: q.name,
      in: "query",
      required: q.required ?? false,
      ...(q.description ? { description: q.description } : {}),
      schema: q.enum ? { type: "string", enum: q.enum } : { type: "string" },
    });
  }
  if (parameters.length) operation.parameters = parameters;

  if (meta?.body) {
    operation.requestBody = {
      required: true,
      content: { "application/json": { schema: z.toJSONSchema(meta.body) } },
    };
  }
  return operation;
}

/**
 * Build a valid OpenAPI 3.1 document from the live Hono routing table.
 *
 * Reads `app.routes` at call time (so it sees every route regardless of registration order),
 * skips middleware (method "ALL") and the static `/*` catch-all, and emits one operation per
 * (method, path). Mutating routes carry their Zod body schema as a JSON-Schema request body.
 */
export function buildOpenApiDoc(app: Hono): object {
  const ERROR_REF = "#/components/schemas/ErrorResponse";
  const paths: Record<string, Record<string, unknown>> = {};
  const seen = new Set<string>();

  for (const r of app.routes) {
    const method = r.method;
    if (method === "ALL") continue; // middleware, not an operation
    if (r.path === "/*" || r.path === "*") continue; // static PWA catch-all
    if (!r.path.startsWith("/api/") && !r.path.startsWith("/oauth/")) continue;

    const openApiPath = toOpenApiPath(r.path);
    const verb = method.toLowerCase();
    const dedupeKey = `${method} ${openApiPath}`;
    if (seen.has(dedupeKey)) continue; // a route can be registered once but we stay defensive
    seen.add(dedupeKey);

    const meta = META[`${method} ${r.path}`];
    const operation = buildOpenApiOperation(method, openApiPath, meta, ERROR_REF);

    let entry = paths[openApiPath];
    if (!entry) {
      entry = {};
      paths[openApiPath] = entry;
    }
    entry[verb] = operation;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "RepoYeti API",
      version: VERSION,
      description:
        "Local-first, VCS-agnostic repository daemon. Bound to 127.0.0.1; /api/* is gated by the " +
        "owner-auth middleware except for the public probes and this document.",
    },
    paths,
    components: {
      schemas: {
        // Rendered from the same Zod schema response-check.ts enforces on every error body.
        ErrorResponse: z.toJSONSchema(ErrorResponse),
      },
    },
  };
}
