/**
 * argus-lite cookieless telemetry core matching ARGUS POST /ingest/batch.
 * Never transmits PII, device IDs, repo names, branches, remotes, or paths.
 */
import { VERSION } from "./config.ts";

export const DEFAULT_ENDPOINT = "https://analytics.connectionsapi.com/ingest/batch";
const DEFAULT_TIMEOUT_MS = 4000;
const MAX_PROP_LEN = 80;
const MAX_PROPS = 16;

export type EnvRecord = Readonly<Record<string, string | undefined>>;

export interface ArgusEnvelope {
  ingestKey: string;
  tracking: { version: 1; source: "cookieless"; purposes: Record<string, never> };
  events: ArgusEvent[];
}

export interface ArgusEvent {
  eid: string;
  ts: number;
  path: string;
  type: "custom" | "click";
  name?: string;
  element?: { tag: "argus-lite"; id: string };
  props: Record<string, string | number | boolean>;
}

export interface ArgusClientOptions {
  ingestKey: string;
  app?: string;
  version?: string;
  envPrefix?: string;
  path?: string;
  endpoint?: string;
  timeoutMs?: number;
  disabled?: boolean;
  fetchImpl?: typeof fetch;
  env?: EnvRecord;
}

export interface ArgusClient {
  enabled: () => boolean;
  checkin: (extraProps?: Record<string, unknown>) => Promise<boolean>;
  trackClick: (id: string) => Promise<boolean>;
  trackEvent: (name: string, props?: Record<string, unknown>) => Promise<boolean>;
}

const REPOYETI_INGEST_KEY = "ak_37ff7d0a32edba2a4818fd33d379c971129a";
const REPOYETI_APP = "repoyeti";
const REPOYETI_ENV_PREFIX = "REPOYETI";

function envGet(key: string, env?: EnvRecord): string | undefined {
  try {
    if (env) return env[key];
    return typeof process !== "undefined" && process.env ? process.env[key] : undefined;
  } catch {
    return undefined;
  }
}

function isTruthyEnv(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized !== "" && normalized !== "0" && normalized !== "false";
}

export function isTelemetryDisabled(
  envPrefix?: string,
  explicitDisabled?: boolean,
  env?: EnvRecord,
): boolean {
  if (explicitDisabled === true) return true;
  const dnt = envGet("DO_NOT_TRACK", env);
  if (dnt === "1" || dnt === "true" || dnt === "yes") return true;
  if (envPrefix && isTruthyEnv(envGet(`${envPrefix}_NO_PING`, env))) return true;
  if (envPrefix === "REPOYETI" && envGet("REPOYETI_DEV", env) === "1") return true;
  if (envGet("NODE_ENV", env) === "test" || envGet("BUN_ENV", env) === "test") return true;
  if (isTruthyEnv(envGet("CI", env))) return true;
  try {
    const nav = globalThis.navigator as
      | { globalPrivacyControl?: boolean; doNotTrack?: string | null }
      | undefined;
    if (
      nav &&
      (nav.globalPrivacyControl === true || nav.doNotTrack === "1" || nav.doNotTrack === "yes")
    ) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function sanitizePropValue(value: unknown): string | number | boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return undefined;
  if (trimmed.includes("@") || /[\\/]/.test(trimmed) || /\d{5,}/.test(trimmed)) return undefined;
  return trimmed.slice(0, MAX_PROP_LEN);
}

export function sanitizeProps(props: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!props || typeof props !== "object") return out;
  let count = 0;
  for (const [k, v] of Object.entries(props as Record<string, unknown>)) {
    if (count >= MAX_PROPS) break;
    if (!/^[a-zA-Z0-9_.-]{1,40}$/.test(k)) continue;
    const clean = sanitizePropValue(v);
    if (clean === undefined) continue;
    out[k] = clean;
    count += 1;
  }
  return out;
}

export function sanitizeId(id: unknown): string | null {
  if (typeof id !== "string") return null;
  const trimmed = id.trim().replace(/\s+/g, " ");
  if (!trimmed || trimmed.includes("@") || /[\\/]/.test(trimmed) || /\d{5,}/.test(trimmed)) {
    return null;
  }
  return /^[\p{L}\p{N}._:-]{1,80}$/u.test(trimmed) ? trimmed : null;
}

function makeEventId(now = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `${now.toString(36)}-${rand.slice(0, 16)}`;
}

function detectOs(): string {
  try {
    if (typeof process !== "undefined" && process.platform) return process.platform;
  } catch {
    // ignore
  }
  return "web";
}

function detectArch(): string {
  try {
    if (typeof process !== "undefined" && process.arch) return process.arch;
  } catch {
    // ignore
  }
  return "unknown";
}

export function buildEnvelope(ingestKey: string, events: ArgusEvent[]): ArgusEnvelope {
  return {
    ingestKey,
    tracking: { version: 1, source: "cookieless", purposes: {} },
    events,
  };
}

export function createArgusClient(options: ArgusClientOptions): ArgusClient {
  const {
    ingestKey,
    app = "app",
    version = "0.0.0",
    envPrefix,
    path = "/desktop",
    endpoint = DEFAULT_ENDPOINT,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    disabled = false,
    fetchImpl,
    env,
  } = options;

  const validKey = typeof ingestKey === "string" && /^ak_[A-Za-z0-9_.-]{8,128}$/.test(ingestKey);

  function send(events: ArgusEvent[]): Promise<boolean> {
    if (
      !validKey ||
      isTelemetryDisabled(envPrefix, disabled, env) ||
      !Array.isArray(events) ||
      events.length === 0
    ) {
      return Promise.resolve(false);
    }
    const doFetch = fetchImpl ?? globalThis.fetch;
    if (typeof doFetch !== "function") return Promise.resolve(false);
    const body = JSON.stringify(buildEnvelope(ingestKey, events));
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => {
          try {
            controller.abort();
          } catch {
            // ignore
          }
        }, timeoutMs)
      : null;
    if (timer && typeof timer === "object" && typeof timer.unref === "function") timer.unref();
    return Promise.resolve()
      .then(() =>
        doFetch(endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "user-agent": `${String(app).replace(/[^A-Za-z0-9_-]/g, "") || "App"}/${version} (argus-lite; ${detectOs()})`,
          },
          body,
          ...(controller ? { signal: controller.signal } : {}),
        }),
      )
      .then((res) => Boolean(res?.ok))
      .catch(() => false)
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
  }

  function makeEvent(event: Omit<ArgusEvent, "eid" | "ts" | "path">): ArgusEvent {
    const now = Date.now();
    return {
      eid: makeEventId(now),
      ts: now,
      path,
      ...event,
    };
  }

  return {
    enabled: () => validKey && !isTelemetryDisabled(envPrefix, disabled, env),
    checkin: (extraProps: Record<string, unknown> = {}) =>
      send([
        makeEvent({
          type: "custom",
          name: "app_open",
          props: sanitizeProps({
            app,
            version,
            os: detectOs(),
            arch: detectArch(),
            ...extraProps,
          }),
        }),
      ]),
    trackClick: (id: string) => {
      const safeId = sanitizeId(id);
      if (!safeId) return Promise.resolve(false);
      return send([
        makeEvent({
          type: "click",
          element: { tag: "argus-lite", id: safeId },
          props: sanitizeProps({ app, version }),
        }),
      ]);
    },
    trackEvent: (name: string, props: Record<string, unknown> = {}) => {
      const safeName = sanitizeId(name);
      if (!safeName) return Promise.resolve(false);
      return send([
        makeEvent({
          type: "custom",
          name: safeName,
          props: sanitizeProps({ app, version, ...props }),
        }),
      ]);
    },
  };
}

export const telemetry = createArgusClient({
  ingestKey: REPOYETI_INGEST_KEY,
  app: REPOYETI_APP,
  version: VERSION,
  envPrefix: REPOYETI_ENV_PREFIX,
  path: "/desktop",
});

/** Fire a cookieless `app_open` check-in (no-op when telemetry is disabled). */
export function checkin(): Promise<boolean> {
  return telemetry.checkin();
}

/** Fire a sanitized click event for a key git/UI action (never repo names, branches, remotes, or paths). */
export function trackClick(actionId: string): Promise<boolean> {
  return telemetry.trackClick(actionId);
}
