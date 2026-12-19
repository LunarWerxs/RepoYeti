#!/usr/bin/env bun
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { $ } from "bun";
import pkg from "../package.json";

/**
 * Build a distributable RepoYeti executable into `dist/`:
 *   dist/repoyeti[.exe] — the compiled daemon + embedded PWA
 *
 * Run: `bun run scripts/build.ts`
 */
const ROOT = join(import.meta.dir, "..");
const DIST = join(ROOT, "dist");
const TMP = join(ROOT, "tmp", "release-build");
const isWin = process.platform === "win32";
const outBin = join(DIST, isWin ? "repoyeti.exe" : "repoyeti");

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(path));
    else if (entry.isFile()) out.push(path);
  }
  return out.sort();
}

function importPath(fromFile: string, target: string): string {
  const rel = relative(dirname(fromFile), target).replaceAll("\\", "/");
  return rel.startsWith(".") ? rel : `./${rel}`;
}

/** Generate the compile-only entrypoint that embeds every Vite output as a Bun file asset. */
function writeReleaseEntrypoint(): string {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  const entry = join(TMP, "entry.ts");
  const webRoot = join(ROOT, "web", "dist");
  const files = filesUnder(webRoot);
  const imports = files.map(
    (file, index) =>
      `import asset${index} from ${JSON.stringify(importPath(entry, file))} with { type: "file" };`,
  );
  const routes = files.map((file, index) => [
    `/${relative(webRoot, file).replaceAll("\\", "/")}`,
    `asset${index}`,
  ]);

  // The tray toolkit (misc\RepoYeti-Tray.exe plus its config/icon), embedded the same way as
  // the web assets above so a compiled single-file exe can still place and start its own tray
  // icon; see src/tray-bootstrap.mjs. Windows-only: the tray host is a Win32 program, so there
  // is nothing to embed on another OS. A file missing on disk THROWS rather than shipping an
  // exe that can never show its icon with no warning at all: that silent drop is the exact
  // 2026-09-11 bug this embedding fixes.
  const trayFiles = isWin
    ? ["RepoYeti-Tray.exe", "RepoYeti-Tray.json", "RepoYeti.ico"].map((name) => {
        const path = join(ROOT, "misc", name);
        if (!existsSync(path)) {
          throw new Error(
            `missing tray toolkit file: ${path}. A build without the tray toolkit ships an app ` +
              "that can never show its icon; a silent drop is the bug being fixed.",
          );
        }
        return path;
      })
    : [];
  const trayImports = trayFiles.map(
    (file, index) =>
      `import tray${index} from ${JSON.stringify(importPath(entry, file))} with { type: "file" };`,
  );
  const traySection = trayFiles.length
    ? `(globalThis as { __REPOYETI_EMBEDDED_TRAY__?: Readonly<Record<string, string>> })
  .__REPOYETI_EMBEDDED_TRAY__ = Object.freeze({
${trayFiles.map((file, index) => `  ${JSON.stringify(basename(file))}: tray${index},`).join("\n")}
});
`
    : "";

  writeFileSync(
    entry,
    `${[...imports, ...trayImports].join("\n")}

(globalThis as { __REPOYETI_EMBEDDED_WEB__?: Readonly<Record<string, string>> })
  .__REPOYETI_EMBEDDED_WEB__ = Object.freeze({
${routes.map(([route, asset]) => `  ${JSON.stringify(route)}: ${asset},`).join("\n")}
});
${traySection}(globalThis as { __REPOYETI_RELEASE_BUILD__?: boolean }).__REPOYETI_RELEASE_BUILD__ = true;
await import(${JSON.stringify(importPath(entry, join(ROOT, "src", "index.ts")))});
`,
  );
  return entry;
}

console.log("→ clean dist/");
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

console.log("→ build web (vite)");
await $`bun run --cwd ${join(ROOT, "web")} build:fast`;

console.log("→ compile daemon + embedded web app (bun --compile)");
const releaseEntry = writeReleaseEntrypoint();
try {
  // The optional Lore SDK remains external because it is native FFI. A standalone release uses
  // the already-supported `lore` CLI fallback when installed; it no longer ships Koffi's source,
  // docs, and native binaries for every operating system beside a 99 MB executable.
  if (isWin) {
    await $`bun build --compile --aot --trim --format=esm --compile-exec-argv=--disallow-code-generation-from-strings --minify --external @lore-vcs/sdk --external koffi --windows-hide-console --windows-icon=${join(ROOT, "misc", "RepoYeti.ico")} --windows-title=RepoYeti --windows-publisher=LunarWerx --windows-version=${`${pkg.version}.0`} --windows-description=${"System-wide remote Git manager"} ${releaseEntry} --outfile ${outBin}`;
  } else {
    await $`bun build --compile --aot --trim --format=esm --compile-exec-argv=--disallow-code-generation-from-strings --minify --external @lore-vcs/sdk --external koffi ${releaseEntry} --outfile ${outBin}`;
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log(`\n✓ Built ${outBin}`);
console.log(`  Run it:  ${isWin ? "dist\\repoyeti.exe" : "./dist/repoyeti"}`);
