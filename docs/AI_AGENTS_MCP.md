# Git MCP server for AI agents

RepoYeti includes an MCP server. It lets Claude Code, Cursor or any other MCP client read your local git repos, and commit, pull or push with your approval.

## Connect it

Start RepoYeti, then add this server to your client. The command is `repoyeti` and the argument is `mcp`:

```json
{
  "mcpServers": {
    "repoyeti": {
      "command": "repoyeti",
      "args": ["mcp"]
    }
  }
}
```

If `repoyeti` is not on your `PATH`, use the full path to the program.

## You approve the changes

Reading is free. When an agent asks to change something, the request shows up in your dashboard and waits for you. If nobody answers, it is refused. You can also send these requests to [your own approval service](APPROVAL_WEBHOOK.md).

## What an agent can use

| Tool | What it is for |
| --- | --- |
| `list_repos`, `repo_status`, `repo_changes`, `drift` | See every repo and what changed |
| `git_diff`, `git_log`, `git_search` | Read the changes and the history |
| `list_branches`, `list_stashes` | See branches and stashes |
| `fixup_base` | Find which unpushed commit a change belongs to |
| `triage_briefing` | Get a summary of what needs attention |
| `git_fetch`, `git_pull`, `git_push`, `git_commit` | Run git |
| `create_branch`, `git_checkout` | Work with branches |
| `list_collaborations`, `collaboration_status`, `collaboration_diff`, `collaboration_commit_sync` | Work on repos shared with you |

There is no tool for force-push, `reset --hard` or rebase.

Prefer HTTP? The full API is described at `GET /api/openapi.json` on your own RepoYeti.

[Back to RepoYeti](../README.md)
