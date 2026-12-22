# Weir MCP server — X (Twitter) data for AI agents

Weir is a remote MCP server that gives Claude, ChatGPT, Cursor, VS Code, Codex and any other MCP
client read-only access to public X (Twitter) data: search with X's own operators, posts, replies,
quotes, threads, profiles, followers, Lists, Spaces and long-form X Articles, plus monitors that
report what is new.

```
https://api.weirapp.io/mcp
```

Streamable HTTP. Clients sign in with OAuth on first use, so there is no key to paste; headless
runs can send an API key as a bearer token instead. No X account or X API key is needed.

- Website: https://weirapp.io
- Docs: https://docs.weirapp.io/mcp
- Official MCP Registry: `io.weirapp/weir`
- Pricing: 2,000 free credits a month without a card, then prepaid credits from $10 for 60,000 that
  never expire. A post costs 1 credit, a profile 2, and a call 1. Failed calls are free.

This repository holds a plugin for Claude Code, Codex and Cursor, a Gemini CLI extension, an agent
skill, a command line and ready-made client configurations, plus a Dify plugin (`dify/weir`) that is
waiting for the marketplace's review. The server itself is hosted; there is nothing to run.

**Coming from TwitterAPI.io?** It shut down on 19 December 2026 (every call answers HTTP 410
`service_discontinued`). Add the URL above in place of its MCP server, or move your code with the
endpoint-by-endpoint guide: https://weirapp.io/blog/migrate-from-twitterapi-io. Weir is read-only
and has no real-time stream (monitors run every 15 minutes at best).

**Writing code against the API?** A second server searches Weir's documentation, with no sign-in:

```
https://docs.weirapp.io/api/mcp
```

Its tools are `search_docs`, `read_doc` and `list_docs`. In Claude Code:
`claude mcp add --transport http weir-docs https://docs.weirapp.io/api/mcp`.

## Documentation

The [docs folder](docs/README.md) has a page for each group of endpoints (Twitter search API,
followers API, user timeline, threads, Lists, Spaces, monitors and webhooks), each with its price,
parameters, a curl example and a Python example.

- [Pricing](docs/pricing.md): what 1,000 posts, profiles or followers cost, worked out.
- [Connect an AI app](docs/connect.md): Claude, ChatGPT, Cursor, Codex and VS Code.
- [Add Weir to Claude in one click](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Weir&connectorUrl=https%3A%2F%2Fapi.weirapp.io%2Fmcp):
  opens Claude's "Add custom connector" dialog with Weir filled in, for you to confirm.

## Install in one command

| Where | Command |
| --- | --- |
| Claude Code (plugin: the server plus a skill that tells Claude when to use it) | `/plugin marketplace add tarun-khatri/weir-mcp`, then `/plugin install weir@weir` |
| Gemini CLI (extension: the server plus `GEMINI.md`) | `gemini extensions install https://github.com/tarun-khatri/weir-mcp` |
| Any agent that reads skills | `npx skills add tarun-khatri/weir-mcp` |

Each one signs you in with OAuth in the browser the first time a tool runs. Step-by-step guide for
Claude Code: https://weirapp.io/integrations/claude-code

## Set it up by hand

| Client | How |
| --- | --- |
| Claude (web, desktop, mobile) | Customize → Connectors → + Add → Add custom connector, URL `https://api.weirapp.io/mcp` (Team/Enterprise: Organization settings → Connectors) |
| Claude Code | `claude mcp add --transport http weir https://api.weirapp.io/mcp`, then `/mcp` to sign in |
| ChatGPT | Plugins → Add custom MCP server, URL `https://api.weirapp.io/mcp` (plan permitting) |
| Cursor | [`configs/cursor.mcp.json`](configs/cursor.mcp.json) in `~/.cursor/mcp.json` |
| VS Code (Copilot) | [`configs/vscode.mcp.json`](configs/vscode.mcp.json) in `.vscode/mcp.json` |
| Codex | [`configs/codex.config.toml`](configs/codex.config.toml) in `~/.codex/config.toml`, then `codex mcp login weir` |
| Devin Desktop | [`configs/devin-desktop.mcp_config.json`](configs/devin-desktop.mcp_config.json) |
| CI / headless (API key) | [`configs/claude-code.mcp.json`](configs/claude-code.mcp.json) with `WEIR_API_KEY` in the environment |

Full, current instructions for every client: https://docs.weirapp.io/mcp-coding-agents and
https://docs.weirapp.io/mcp-chat-apps

Check it works: ask your assistant "What's my Weir usage?" — it calls `get_usage`, which is free.

## Tools

34 tools. The ones used most:

- **Search:** `search_x` (X's own operators, 20 posts a page), `search_x_users`
- **Posts:** `get_x_post`, `get_x_posts` (many at once), `get_x_thread`, `get_x_replies`,
  `get_x_quotes`, `get_x_retweeters`, `get_x_article`
- **Accounts:** `get_x_user`, `get_x_user_posts`, `get_x_user_followers`, `get_x_user_following`,
  `get_x_user_about` (the country X shows)
- **Lists and Spaces:** `get_x_list_posts`, `get_x_list_members`, `get_x_space`
- **Account and monitors:** `get_usage`, `get_limits`, `list_monitors`, `list_monitor_results`

All data tools are read-only and annotated as such. Tools accept pasted links as well as ids.

## Example prompts

- "What are developers on X saying about usage-based pricing this month? Summarise the main points."
- "Read the replies to https://x.com/… and group the main objections."
- "Read this X Article and give me the key claims: https://x.com/…/status/…"
- "Find recent X posts from @OpenAI with at least 500 likes about agents."

## Notes

Weir reads public data only and never posts, likes or messages. It is independent and not
affiliated with X Corp. Support: support@weirapp.io
