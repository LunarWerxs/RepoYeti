import { describe, expect, test } from "bun:test";
import {
  DEFAULT_ENDPOINT,
  createArgusClient,
  isTelemetryDisabled,
  sanitizeId,
  sanitizeProps,
  telemetry,
  trackClick,
} from "../src/telemetry.ts";

describe("argus-lite telemetry (RepoYeti)", () => {
  test("respects REPOYETI_NO_PING, DO_NOT_TRACK, REPOYETI_DEV=1, NODE_ENV=test, and CI", () => {
    expect(isTelemetryDisabled("REPOYETI", false, {})).toBe(false);
    expect(isTelemetryDisabled("REPOYETI", false, { REPOYETI_NO_PING: "1" })).toBe(true);
    expect(isTelemetryDisabled("REPOYETI", false, { REPOYETI_NO_PING: "0" })).toBe(false);
    expect(isTelemetryDisabled("REPOYETI", false, { DO_NOT_TRACK: "1" })).toBe(true);
    expect(isTelemetryDisabled("REPOYETI", false, { REPOYETI_DEV: "1" })).toBe(true);
    expect(isTelemetryDisabled("REPOYETI", false, { NODE_ENV: "test" })).toBe(true);
    expect(isTelemetryDisabled("REPOYETI", false, { CI: "true" })).toBe(true);
    expect(telemetry.enabled()).toBe(false);
  });

  test("checkin builds cookieless app_open envelope and strips PII/repo paths", async () => {
    let sentUrl = "";
    let sentBody = "";
    const client = createArgusClient({
      ingestKey: "ak_37ff7d0a32edba2a4818fd33d379c971129a",
      app: "repoyeti",
      version: "1.4.1",
      envPrefix: "REPOYETI",
      env: {},
      fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
        sentUrl = String(input);
        sentBody = String(init?.body ?? "");
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });

    const ok = await client.checkin({
      mode: "daemon",
      repoPath: "C:\\src\\private-repo",
      remoteUrl: "https://user@github.com/org/repo.git",
      branch: "feature/secret-12345",
    });
    expect(ok).toBe(true);
    expect(sentUrl).toBe(DEFAULT_ENDPOINT);

    const parsed = JSON.parse(sentBody);
    expect(parsed.ingestKey).toBe("ak_37ff7d0a32edba2a4818fd33d379c971129a");
    expect(parsed.tracking).toEqual({ version: 1, source: "cookieless", purposes: {} });
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0].type).toBe("custom");
    expect(parsed.events[0].name).toBe("app_open");
    expect(parsed.events[0].props.app).toBe("repoyeti");
    expect(parsed.events[0].props.mode).toBe("daemon");
    expect(parsed.events[0].props.repoPath).toBeUndefined();
    expect(parsed.events[0].props.remoteUrl).toBeUndefined();
    expect(parsed.events[0].props.branch).toBeUndefined();
  });

  test("trackClick sanitizes action IDs and rejects repo paths/remotes/emails", async () => {
    const calls: string[] = [];
    const client = createArgusClient({
      ingestKey: "ak_37ff7d0a32edba2a4818fd33d379c971129a",
      app: "repoyeti",
      version: "1.4.1",
      envPrefix: "REPOYETI",
      env: {},
      fetchImpl: (async (_input: string | URL | Request, init?: RequestInit) => {
        calls.push(String(init?.body ?? ""));
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });

    expect(await client.trackClick("git:push")).toBe(true);
    expect(await client.trackClick("origin/main")).toBe(false);
    expect(await client.trackClick("C:\\Users\\bob\\repo")).toBe(false);
    expect(await client.trackClick("dev@lunarwerx.com")).toBe(false);
    expect(calls).toHaveLength(1);

    const body = JSON.parse(calls[0] ?? "{}");
    expect(body.events[0].type).toBe("click");
    expect(body.events[0].element).toEqual({ tag: "argus-lite", id: "git:push" });

    expect(sanitizeId("git:commit")).toBe("git:commit");
    expect(sanitizeId("refs/heads/main")).toBeNull();
    expect(sanitizeProps({ remote: "https://example.com/repo.git" })).toEqual({});
    expect(await trackClick("git:push")).toBe(false); // disabled under NODE_ENV=test
  });
});
