/**
 * RY-002: Compiled single-file upgrade with a stale `<exeDir>/misc/` v1 sidecar.
 * When the compiled binary embeds a complete v2 tray toolkit, resolveTrayAppRoot and
 * materializeEmbeddedTray must materialize and select `<stateDir>/tray/<version>` instead
 * of pinning to the un-upgradable `<exeDir>/misc/` folder from an earlier `-with-tray` zip.
 */
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { materializeEmbeddedTray, resolveTrayAppRoot } from "../src/cli/lifecycle.ts";
import { startTrayHostIfMissing } from "../src/tray-bootstrap.mjs";
import { mkScratchDir } from "./helpers/scratch.ts";
import { useSuiteTimeout } from "./helpers/timeouts.ts";

useSuiteTimeout();

test("resolveTrayAppRoot selects <stateDir>/tray/<version> for compiled builds with a complete embedded toolkit", () => {
  const root = mkScratchDir("gm-tray-root-");
  const exeDir = join(root, "install");
  const stateDir = join(root, "state");
  const sourceRoot = join(root, "source");
  const execPath = join(exeDir, "RepoYeti.exe");

  const completeEmbedded = {
    "RepoYeti-Tray.exe": "/$bunfs/RepoYeti-Tray.exe",
    "RepoYeti-Tray.json": "/$bunfs/RepoYeti-Tray.json",
    "RepoYeti.ico": "/$bunfs/RepoYeti.ico",
  };

  expect(
    resolveTrayAppRoot({
      compiled: true,
      execPath,
      sourceRoot,
      stateDir,
      version: "2.0.0",
      embedded: completeEmbedded,
    }),
  ).toBe(join(stateDir, "tray", "2.0.0"));

  expect(
    resolveTrayAppRoot({
      compiled: true,
      execPath,
      sourceRoot,
      stateDir,
      version: "2.0.0",
      embedded: { "RepoYeti-Tray.exe": "/$bunfs/RepoYeti-Tray.exe" },
    }),
  ).toBe(exeDir);

  expect(
    resolveTrayAppRoot({
      compiled: false,
      execPath,
      sourceRoot,
      stateDir,
      version: "2.0.0",
      embedded: completeEmbedded,
    }),
  ).toBe(sourceRoot);
});

test("materializeEmbeddedTray materializes v2 into <stateDir>/tray/<version> even when a stale v1 <exeDir>/misc/ sidecar exists", async () => {
  const root = mkScratchDir("gm-tray-upgrade-");
  const exeDir = join(root, "install");
  const staleMisc = join(exeDir, "misc");
  const stateDir = join(root, "state");
  const embedDir = join(root, "embedded-v2");
  const sourceRoot = join(root, "source");
  mkdirSync(staleMisc, { recursive: true });
  mkdirSync(embedDir, { recursive: true });

  const v1ExeBytes = new Uint8Array([1, 1, 1, 1]);
  const v2ExeBytes = new Uint8Array([2, 2, 2, 2, 2, 2]);
  const v2IcoBytes = new Uint8Array([9, 8, 7, 6]);

  writeFileSync(join(staleMisc, "RepoYeti-Tray.exe"), v1ExeBytes);
  writeFileSync(
    join(staleMisc, "RepoYeti-Tray.json"),
    JSON.stringify({ appRoot: "..", compiledExe: "RepoYeti.exe", displayName: "RepoYeti v1" }),
  );
  writeFileSync(join(staleMisc, "RepoYeti.ico"), new Uint8Array([0]));

  const embedded = {
    "RepoYeti-Tray.exe": join(embedDir, "RepoYeti-Tray.exe"),
    "RepoYeti-Tray.json": join(embedDir, "RepoYeti-Tray.json"),
    "RepoYeti.ico": join(embedDir, "RepoYeti.ico"),
  };
  writeFileSync(embedded["RepoYeti-Tray.exe"], v2ExeBytes);
  writeFileSync(
    embedded["RepoYeti-Tray.json"],
    JSON.stringify({ appRoot: "..", compiledExe: "repoyeti.exe", displayName: "RepoYeti v2" }),
  );
  writeFileSync(embedded["RepoYeti.ico"], v2IcoBytes);

  const execPath = join(exeDir, "RepoYeti.exe");
  const result = await materializeEmbeddedTray({
    compiled: true,
    execPath,
    sourceRoot,
    stateDir,
    version: "2.0.0",
    embedded,
    platform: "win32",
  });

  const expectedDir = join(stateDir, "tray", "2.0.0");
  expect(result.reason).toBe("materialized");
  expect(result.dir).toBe(expectedDir);
  expect(result.wrote.sort()).toEqual(["RepoYeti-Tray.exe", "RepoYeti-Tray.json", "RepoYeti.ico"].sort());

  expect(new Uint8Array(readFileSync(join(expectedDir, "RepoYeti-Tray.exe")))).toEqual(v2ExeBytes);
  const patchedConfig = JSON.parse(readFileSync(join(expectedDir, "RepoYeti-Tray.json"), "utf8")) as {
    appRoot: string;
    compiledExe: string;
    displayName: string;
  };
  expect(patchedConfig).toEqual({
    appRoot: exeDir,
    compiledExe: "RepoYeti.exe",
    displayName: "RepoYeti v2",
  });

  const spawned: Array<{ exe: string; cwd: string; config: string }> = [];
  const startResult = await startTrayHostIfMissing({
    appRoot: resolveTrayAppRoot({
      compiled: true,
      execPath,
      sourceRoot,
      stateDir,
      version: "2.0.0",
      embedded,
    }),
    compiled: true,
    configFile: "RepoYeti-Tray.json",
    hideTray: () => false,
    toolkitDir: result.dir!,
    platform: "win32",
    headless: false,
    isRunning: async () => false,
    spawnHost: (exe: string, cwd: string, config: string) => void spawned.push({ exe, cwd, config }),
  });
  expect(startResult.start).toBe(true);
  expect(spawned).toEqual([
    {
      exe: join(expectedDir, "RepoYeti-Tray.exe"),
      cwd: expectedDir,
      config: "RepoYeti-Tray.json",
    },
  ]);
});
