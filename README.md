<a href="https://repoyeti.com"><img src=".github/readme.webp" alt="RepoYeti: push a hotfix from your phone. A yeti rolls a fix up the mountain to main" width="100%"></a>

# RepoYeti

A self-hosted git client for your phone. See and run every repo on your computer from any browser, with one small program on your machine.

**[Download](https://github.com/LunarWerxs/RepoYeti/releases)** · [Website](https://repoyeti.com) · [Install](#install) · [FAQ](#faq) · [Changelog](CHANGELOG.md)

[![Release](https://img.shields.io/github/v/release/LunarWerxs/RepoYeti?sort=semver&color=2e7df6)](https://github.com/LunarWerxs/RepoYeti/releases) [![Stars](https://img.shields.io/github/stars/LunarWerxs/RepoYeti?color=f6b02e)](https://github.com/LunarWerxs/RepoYeti/stargazers) [![Discord](https://img.shields.io/badge/Discord-join_the_community-5865F2?logo=discord&logoColor=white)](https://discord.gg/PsWpeNUzhk)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-lunarwerxs-repoyeti-d422f9dc/badge.svg)](https://www.tensorblock.co/mcp/servers/github-lunarwerxs-repoyeti-d422f9dc)


## TL;DR

- **Every repo at a glance.** See which ones have changes, and which are ahead or behind. It updates by itself.
- **The full history**, drawn as a graph with branches and merges.
- **Read and edit the code.** Diffs open in the same editor VS Code uses, and you can save from your phone.
- **Look before you pull.** See what is coming and what would clash, before anything changes.
- **Smart Commit.** AI sorts a messy set of changes into tidy commits. Use your own key, and Groq's is free.
- **Hard to break things.** No force-push, no `reset --hard` and no rebase.
- **Yours.** One file on your own computer, with no cloud account.

<table align="center">
  <tr>
    <td align="center"><img src=".github/screenshots/dashboard-mobile.png" width="230" alt="Live repo grid on a phone: every repo's branch, dirty, ahead/behind at a glance" /></td>
    <td><img src=".github/spacer.png" width="34" height="1" alt="" /></td>
    <td align="center"><img src=".github/screenshots/graph-mobile.png" width="230" alt="Git-graph history on a phone, with commit-activity chart, lanes and merges" /></td>
    <td><img src=".github/spacer.png" width="34" height="1" alt="" /></td>
    <td align="center"><img src=".github/screenshots/diff-mobile.png" width="230" alt="Monaco diff viewer on a phone" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Every repo at a glance</sub></td>
    <td></td>
    <td align="center"><sub>Commit graph, lanes and merges</sub></td>
    <td></td>
    <td align="center"><sub>Real Monaco diffs</sub></td>
  </tr>
</table>

<p align="center"><img src=".github/demo.gif" alt="RepoYeti in motion: the repo grid updating live as repositories change, opening a commit graph, and scrolling a diff" width="720" /></p>

## Install

1. **[Download your platform](https://github.com/LunarWerxs/RepoYeti/releases)** - Windows x64 (`repoyeti-windows-x64.exe`, `.zip`, `-with-tray.zip`, or `-portable.zip`), Linux x64/ARM64 (`repoyeti-linux-x64.tar.gz`, `repoyeti-linux-arm64.tar.gz`), or macOS Apple silicon/Intel (`repoyeti-macos-arm64.tar.gz`, `repoyeti-macos-x64.tar.gz`).
2. Run it. The dashboard is compiled into the binary, so there is no `web` or `node_modules` folder to keep beside it.

```sh
repoyeti add-root ~/code   # point it at where your repos live
repoyeti start             # daemon on 127.0.0.1:7171
```

To reach it from your phone, sign in once in the dashboard, then open a Cloudflare tunnel (the address is printed; the dashboard shows its QR code):

```sh
repoyeti start --tunnel
```

> **The tray icon comes with both downloads.** The icon is drawn by a small separate launcher (`misc\RepoYeti-Tray.exe`); the zip ships it beside the exe, and since 1.0.2 the single-file `repoyeti.exe` carries it inside the binary and writes it out beside its own state on first run, so either download gets you the icon, Quit and the auto-restart supervisor. (Before 1.0.2 the bare exe had none, and this line said so as though it were a decision.) `misc\Create-Shortcut.ps1` still makes a shortcut that launches through the tray host directly.

> **Signed.** Starting with 1.0.1 the Windows executable, the tray launcher and the tray scripts are Authenticode-signed as **LUNARWERX LLC** through Azure Trusted Signing, and timestamped, so Windows names the publisher instead of warning about an unknown one. SmartScreen still rates new signing identities on reputation, so a very early download may show a prompt that now says who published it. Every release also publishes a `SHA256SUMS.txt`.

> **`--tunnel` needs [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)** on `PATH`; it is not bundled. Check with `cloudflared --version`. If it is missing, RepoYeti says so and keeps serving locally. Sign-in over a tunnel returns through RepoYeti's registered callback at `app.repoyeti.com`; your dashboard and git traffic never pass through it. See [Remote access](docs/STABLE_ADDRESS.md).

### Updates

RepoYeti checks for a new version and tells you. Turn on automatic updates in Settings and it installs them itself, after checking the download.

**Update cooldown.** Set `autoUpdateCooldownDays` (0 to 30, through `PUT /api/settings` or `~/.repoyeti/config.json`) and the auto-update timer only announces or installs an update at least that many days old: counted from the release's GitHub publication date. A bad or compromised release then has that long to be caught before your machine takes it. A manual check or install ignores it.

## Features

<details>
<summary>Everything it does</summary>

|  |  |
|---|---|
| 📡 **Live repo grid** | Every repository under your roots, with branch, dirty count, and ahead/behind. Driven by a filesystem watcher, so it reflects a commit you made in a terminal a second ago. **Fetch all** sweeps the set with per-repo progress and a Stop button |
| 🌿 **Git-graph history** | Lanes, merges and tags, paged lazily so a 40,000-commit repo opens as fast as a new one. Pending work (uncommitted changes, live collaborators, and agent approvals) sits above a live `now` divider with dashed connectors, branch-lane presence pills, and click-to-preview commit nodes. Each commit shows its touched files and line delta; a commit-activity chart sits above it. Resizable, because a phone screen is short |
| 🔍 **Monaco diffs** | The real VS Code editor, not a re-implementation: syntax highlighting for everything it knows, side-by-side or inline, HEAD-↔-working-tree, and an editor you can save from |
| 👀 **Preview a pull** | See the incoming commits, the files they touch, and any conflicts they would cause **before** you pull. Nothing is fetched, nothing is merged, nothing is written by looking |
| 🤖 **Smart Commit (AI)** | Hands a messy working tree to your chosen model and gets back scoped commits with written messages, which you approve, edit or throw away. Also writes single commit messages and resolves conflicts. Groq, OpenAI, Claude, Gemini, OpenRouter and DeepSeek, under your own key |
| ☑️ **Bulk actions** | Select any number of repos (Shift-click a range, Ctrl+A for all) and pin, star, hide, remove, pull or push them at once. Pin, star, hide and remove undo |
| 🪪 **Per-repo identities** | The right name and email per repository, applied at commit time, with rules that match by path. No more `--amend --author` the next morning |
| 🔐 **Per-repo accounts** | Multiple GitHub accounts, pinned per repository, so a push from the work repo uses the work credential and never silently uses the other one |
| ☁️ **Cloudflare Artifacts** | Repos whose remote is on [Cloudflare Artifacts](https://developers.cloudflare.com/artifacts/) push, pull and fetch with no token in the remote URL. Save one Cloudflare API token in Settings; each operation gets its own short-lived token for that one repo, read-only unless it pushes |
| 📱 **A real PWA** | Install it to the home screen. It reconnects after the phone sleeps, survives a backgrounded tab mid-operation, and asks the daemon what happened rather than spinning forever |
| 🌐 **Private tunnel** | `--tunnel` opens a Cloudflare tunnel; the dashboard shows its QR code. Your dashboard and git traffic go through your own tunnel, not through us |
| 🤝 **Agents (MCP)** | `repoyeti mcp` exposes your repos to an AI agent with an approval gate on anything that mutates, so the agent asks before it commits (or asks [your own policy service](docs/APPROVAL_WEBHOOK.md), which can approve, deny or rewrite the call). Inline approval review cards show pending-file diff previews and an optional **Send back** feedback note returned directly to the waiting agent. The full HTTP surface is at `GET /api/openapi.json` |
| 🛡️ **Safe by construction** | Force-push, `reset --hard` and rebase are not implemented, not hidden. Pulls are fast-forward-only and stop rather than merge when a branch has diverged |
| 🏠 **Self-hosted** | A single compiled binary with the dashboard inside it. Local state lives in `~/.repoyeti/`; your repositories are never written to except by the git commands you ask for |

<div align="center">
  <img src=".github/screenshots/graph-desktop.png" width="88%" alt="Git-graph history in a desktop browser: commit-activity chart above lanes, branches and a merge commit" />
  <br /><sub>The same history, opened in a desktop browser</sub>
</div>

</details>

## One daemon, a whole workaround gone

<details>
<summary>What it replaces</summary>

Managing git on a machine you are not sitting at usually means assembling something: a VPN, an SSH client, a tmux session, a second git host. RepoYeti is one binary that makes the working tree you already have reachable from the device already in your hand.

| Instead of... | You already have it |
|---|---|
| **GitHub Desktop**, on a machine you are not at | A dashboard for **every** repo on that machine, opened from anywhere, in a browser |
| The **GitHub mobile app**, which browses github.com but never touches your working tree | Your actual local working tree: real status, real diffs, real commits |
| **Tailscale + SSH + tmux + vim** to commit one file | A tap, a Monaco diff, a commit message, done |
| Standing up a **self-hosted Gitea/Forgejo** just to see repo status remotely | No second git host, no mirroring, no second copy of anything to keep in sync |
| A **cron job that auto-commits** and hopes for the best | Auto-commit that you can watch, with a diff you can read first |
| Writing commit messages on a phone keyboard | **Smart Commit** writes them, you approve them |

Nothing is mirrored, uploaded, or re-hosted. RepoYeti shells out to the same `git` you already use, in the same working tree, as the identity you configured for that repository.

</details>

## AI setup: a free Groq key in 3 clicks

<details>
<summary>Get a free Groq key</summary>

Smart Commit and AI commit messages are bring-your-own-key. There is no bundled key, because Groq revokes any key committed to a public repo. Groq is the suggested provider: free, fast, about thirty seconds.

1. Open **[console.groq.com/keys](https://console.groq.com/keys)** and sign in.
2. Click **Create API Key**, then **Copy**.
3. In the app, open **Settings → AI**, expand **Groq**, and paste it in.

"Generate" lights up right away. Prefer OpenAI, Claude, Gemini, OpenRouter or DeepSeek? Add that key in the same place instead. Your key never leaves the daemon; it is kept in your OS keychain and sent only to the provider it belongs to.

<div align="center">
  <img src=".github/screenshots/diff-desktop.png" width="88%" alt="Monaco diff viewer in a desktop browser, side by side with the repo list" />
  <br /><sub>Real Monaco, side by side with the repo list</sub>
</div>

</details>

## How it works

<details>
<summary>The daemon, the browser and your repos</summary>

```
   your phone  ──HTTPS──►  Cloudflare tunnel  ──►  ┐
                                                   │
   your browser  ────────────────────────────────► ├──►  repoyeti daemon
                                                   │      127.0.0.1:7171
   an AI agent  ──MCP (approval-gated)───────────► ┘      (one compiled binary,
                                                          dashboard embedded)
                                                              │
                                            SQLite  ◄─────────┼─────────►  system git
                                     (~/.repoyeti/)           │           (your real git)
                                                              ▼
                                                    your working tree,
                                                    exactly where it already is
```

Rust (axum, SQLite, your system git) on the daemon; a Vue 3 + Tailwind PWA on the front end, compiled into the binary. Sign-in is "Sign in with Connections" (OIDC / PKCE, zero setup) and is entirely optional. A pluggable VCS backend also supports Lore behind `REPOYETI_LORE=1`.

### The rules

No force-push, no `reset --hard`, no rebase - those live at your desk. Pulls are fast-forward-only. Everything runs as the git identity you set for that repository. Local state stays in `~/.repoyeti/`; nothing is written into your repos.

</details>

## Privacy

<details>
<summary>What leaves your computer</summary>

Nothing is mirrored or uploaded. Git traffic goes to your own remotes with your own credentials, and cloud sign-in and settings sync are off by default - core git management works fully self-hosted and offline, with no LunarWerx account.

<details>
<summary><strong>Exactly what the daemon sends, and how to switch it off</strong></summary>

<br />

The daemon asks Connections Studio (and GitHub if that fails) for the latest release when the dashboard or auto-update checks for one. That request carries the running version, a coarse OS tag (e.g. `windows`), and an install id if your config has one. From that request the server also derives and stores a coarse location (country, region, city, timezone), your network's ASN, locale, and a truncated user agent - but never an IP address. It never sends a hostname, username, file path, account, or anything about your repos.

Separately, a start-up event and some actions (git actions, refresh, MCP tool calls and the like) are counted without any id at Connections analytics as they happen. An event names the action, never a repo, branch, path or commit.

Set `REPOYETI_NO_PING=1` or `DO_NOT_TRACK=1` to stop the events and the identifiers; the update check itself still runs.

If you use AI Smart Commit, AI commit messages or AI conflict resolution, the changed file list and diff (or the conflicted text) goes to the AI provider *you* configured, under *your* key, and only when you press the button. Optional settings sync sends dashboard preferences - never code, credentials or paths - to Connections.

</details>

</details>

## FAQ

<details>
<summary>Questions and answers</summary>

<details>
<summary><strong>Is RepoYeti free?</strong></summary>

<br />

Free for personal use and for qualified non-profits, with every feature included.

Commercial use needs a licence: **[US$29/year](https://licences.lunarwerx.com/buy/04acc04d-d53c-481c-8ea7-5fb77a7ed512)** or **[US$3/month](https://licences.lunarwerx.com/buy/58804f60-ffcc-41d3-912f-0cf1c670dd76)** per installation, meaning per machine running the daemon (the phones and browsers you read it on are not counted). It is a subscription, not a perpetual licence: your subscription must remain active and renewed to continue commercial use. Checkout is handled by Connections, so that is the name on the receipt. Volume pricing for a team is available - ask on [Discord](https://discord.gg/PsWpeNUzhk). Full terms: [repoyeti.com/pricing.md](https://repoyeti.com/pricing.md).

Nothing is ever time-limited or feature-gated, in either case. Your chosen AI provider may charge for Smart Commit usage.

</details>

<details>
<summary><strong>Is RepoYeti open source?</strong></summary>

<br />

No. The source code is private. This repository has the downloads, the guides, the changelog and the issue tracker. Versions through 1.4.2 were published with their source, and those copies keep the license they came with: see [LICENSING.md](LICENSING.md).

</details>

<details>
<summary><strong>Does it work offline?</strong></summary>

<br />

Yes, for local repo work. Browsing repos, reading commit history and diffing need no internet connection and no account. Fetching or pushing still needs whatever network access that remote requires, and reaching the dashboard from your phone needs a Cloudflare tunnel.

</details>

<details>
<summary><strong>What are the system requirements?</strong></summary>

<br />

Prebuilt binaries cover Windows, Linux, and macOS on Apple silicon and Intel. On Windows the release is a single `.exe` with no runtime to install, plus an optional system-tray build. You need `git` on `PATH`. Remote phone access additionally needs `cloudflared` installed separately; RepoYeti detects and reports if it is missing.

</details>

<details>
<summary><strong>How is it different from GitHub Desktop or the GitHub mobile app?</strong></summary>

<br />

GitHub Desktop is a desktop app, not something you open on a phone. The GitHub mobile app browses and reviews repos hosted on github.com, but never drives git in a local working tree. RepoYeti runs on your machine, shells out to your real local git, and puts that same working tree on your phone.

</details>

<details>
<summary><strong>Does my code ever leave my computer?</strong></summary>

<br />

Not to us. Git traffic goes to your own remotes with your own credentials. AI features send the diff to the provider you configured, under your key, only when you trigger them. Beyond that there is a version check and anonymous action counts - see [Privacy](#privacy) for the exact contents and the opt-out.

</details>

<details>
<summary><strong>Do I need an AI provider to use Smart Commit?</strong></summary>

<br />

Some key is required, since RepoYeti ships none (Groq revokes any key committed to a public repo). Groq is free and takes about three clicks from Settings → AI. OpenAI, Claude, Gemini, OpenRouter and DeepSeek work too. Keys live in your OS keychain, are never shown to the dashboard, and are sent only to the provider they belong to.

</details>

<details>
<summary><strong>Why no force-push or rebase?</strong></summary>

<br />

By design. Force-push, `reset --hard` and rebase are not implemented at all - a phone is a bad place to rewrite history, and an accidental tap there is unrecoverable. Pulls are fast-forward-only and stop rather than merge when a branch has diverged. None of this limits your desktop git client; RepoYeti just will not run those commands remotely.

What it does offer for a wrong tap is **Undo last git action** (the repo card's ⋮ menu, or `repoyeti undo|redo <repo> [--dry-run]`). It reads the repository's reflog, so it also covers a commit or pull made outside the app: a branch switch is switched back, a commit is stepped back with its changes left staged, and a pull is stepped back only when no uncommitted edit would be touched. A commit that is already on a remote, or a rebase or cherry-pick, is refused rather than undone.

</details>

<details>
<summary><strong>Is it code-signed?</strong></summary>

<br />

Yes, from 1.0.1 onward. `repoyeti.exe`, the tray launcher `RepoYeti-Tray.exe` and the tray PowerShell scripts are Authenticode-signed as `CN=LUNARWERX LLC` through Azure Trusted Signing and RFC-3161 timestamped, so the signature stays valid after the (deliberately short-lived) certificate expires. Right-click the exe, Properties, Digital Signatures to see it.

Signing is about who published the file. Integrity is handled separately and was already in place: every release publishes `SHA256SUMS.txt`, and the automatic updater fetches that manifest first, refuses a release that has no verifiable checksum, hashes the download and refuses it on mismatch, and makes the new binary report the expected version before swapping it in.

</details>

</details>

## More from LunarWerx

<details>
<summary>Our other apps</summary>

RepoYeti is one of the developer tools LunarWerx Studios builds. These are on GitHub too, most of them free for personal use and running on your own machine:

| Product | What it does | Links |
| --- | --- | --- |
| **DevWebUI** | Start, stop and watch every local dev server across your projects, from a dashboard or an MCP server an AI agent can drive | [site](https://devwebui.lunarwerx.com) · [GitHub](https://github.com/LunarWerxs/DevWebUI) |
| **SageThumbs 2K** | Windows Explorer thumbnails and previews for 521 file types, from a Rust shell extension | [site](https://sagethumbs.lunarwerx.com) · [GitHub](https://github.com/LunarWerxs/SageThumbs-2k) |
| **NormWind** | A zero-config CLI and GitHub Action that rewrites bloated Tailwind CSS classes into canonical ones | [site](https://normwind.lunarwerx.com) · [GitHub](https://github.com/LunarWerxs/NormWind) |
| **AnatomyOf** | An interactive, annotated tour of what is actually inside a source file, for 48 languages | [site](https://anatomyof.lunarwerx.com) · [GitHub](https://github.com/LunarWerxs/AnatomyOf) |
| **QuickDictate** | Hold a hotkey, speak, and it types into whatever Windows app has focus | [site](https://quickdictate.lunarwerx.com) · [GitHub](https://github.com/LunarWerxs/QuickDictate) |
| **PyOverdrive** | A drop-in NumPy accelerator: `enable()` swaps in proof-tested fast paths, call by call | [GitHub](https://github.com/LunarWerxs/PyOverdrive) |

Everything else is at [lunarwerx.com](https://lunarwerx.com) and [github.com/LunarWerxs](https://github.com/LunarWerxs).

</details>

## More

<details>
<summary>Docs and guides</summary>

- **AI agents (MCP):** `repoyeti mcp` exposes local repos, a blame-based "which unpushed commit does this change fix?" lookup (`fixup_base`), accepted collaboration status/diffs and guarded remote commit+sync; the full HTTP surface is at `GET /api/openapi.json`.
- **Open a local dev server from your phone (opt-in):** turn on `portProxy` and `/proxy/<port>/` opens whatever is listening on that port through the dashboard's own sign-in, owner only.
- **[Use git from your phone](docs/GIT_FROM_YOUR_PHONE.md):** set it up and make your first commit.
- **[Use it with an AI agent](docs/AI_AGENTS_MCP.md):** connect Claude Code, Cursor or any MCP client.
- **[Compared with other tools](docs/COMPARISON.md):** GitHub Mobile, GitHub Desktop, SSH and others.
- **[Choose your address](docs/STABLE_ADDRESS.md):** how the phone finds your computer.
- **[Approve agent actions with your own service](docs/APPROVAL_WEBHOOK.md)**

</details>

## ⭐ Like it? Help it grow

Free for personal use and no ads. If RepoYeti earns a place on your machine, a few seconds goes a long way:

- ⭐ **[Star the repo](https://github.com/LunarWerxs/RepoYeti)** - the clearest signal that this is worth maintaining.
- 💬 **[Join the Discord](https://discord.gg/PsWpeNUzhk)** - feature arguments, early builds, and somewhere to shout when something breaks.
- 🐛 **[Open an issue](https://github.com/LunarWerxs/RepoYeti/issues)** - a good bug report is worth more than a star. [#24](https://github.com/LunarWerxs/RepoYeti/issues/24) traced a broken release to the exact commit and got two fixes shipped.

## Credits

[Monaco](https://microsoft.github.io/monaco-editor/) for the diffs · [Rust](https://www.rust-lang.org) and [axum](https://github.com/tokio-rs/axum) for the daemon · [Bun](https://bun.com) to build the dashboard · [Vue 3](https://vuejs.org) and [Tailwind](https://tailwindcss.com) for the dashboard · [`cloudflared`](https://github.com/cloudflare/cloudflared) for the tunnel · file-type icons from [`vscode-icons`](https://github.com/vscode-icons/vscode-icons) (artwork under CC BY-SA).

## What RepoYeti is

<details>
<summary>The longer description</summary>

A remote git client for an Android phone, an iPhone or any browser, and a self-hosted stand-in for GitHub Desktop when you are not at the machine. It drives your real local repos against any git remote: GitHub, GitLab, Bitbucket, Gitea, Forgejo, Cloudflare Artifacts or your own server. RepoYeti is made by [LunarWerx Studios](https://lunarwerx.com), an independent software studio.

</details>

## License

Proprietary, all rights reserved by LunarWerx LLC: see [LICENSE](LICENSE). Free for personal and qualified non-profit use. Commercial, business and government use is **US$29 a year or US$3 a month per installation** ([yearly](https://licences.lunarwerx.com/buy/04acc04d-d53c-481c-8ea7-5fb77a7ed512) · [monthly](https://licences.lunarwerx.com/buy/58804f60-ffcc-41d3-912f-0cf1c670dd76) · [terms](https://repoyeti.com/pricing.md)). Earlier releases keep the license they came with: [licensing details](LICENSING.md).

<div align="center">
<br />
Made by <a href="https://lunarwerx.com">LunarWerx Studios</a>. See <a href="#more-from-lunarwerx">More from LunarWerx</a> for the rest.
</div>
