# How to use git from your phone

RepoYeti lets you see and run the git repositories on your computer from an iPhone, an Android phone or any browser. Your code stays on your computer. The phone is the remote.

## What you need

- A Windows, macOS (Apple Silicon) or Linux computer that stays on, with `git` installed.
- [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) on that computer, so the phone can reach it.
- A phone with a browser. There is no app store download.

## Set it up

1. [Download RepoYeti](https://github.com/LunarWerxs/RepoYeti/releases/latest) for your computer.
2. Tell it where your repos live, then start it:

   ```sh
   repoyeti add-root ~/code
   repoyeti start --tunnel
   ```

3. Scan the QR code with your phone and sign in.
4. Add the page to your home screen if you want it to open like an app.

## Make your first commit from the phone

1. Open a repo that shows changes.
2. Tap a file to read its diff. You can edit it there and save.
3. Write a commit message, or let Smart Commit suggest one with your own AI key.
4. Commit, then push.

## Common questions

**Can I pull and push from my phone?** Yes. Pulls are fast-forward only. If your branch and the remote have split, RepoYeti stops and tells you.

**Can I break something with a wrong tap?** RepoYeti has no force-push, no `reset --hard` and no rebase. You can also undo the last git action.

**Does it work with GitLab, Gitea or my own server?** Yes. It uses the remotes your repos already have, over SSH or HTTPS.

**Do I need to open a port on my router?** No. The tunnel goes out from your computer.

**Does the web address change?** Not with the default one. See [Choose your address](STABLE_ADDRESS.md).

[Back to RepoYeti](../README.md)
