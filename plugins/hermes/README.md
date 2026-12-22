# Weir for Hermes Agent

Public X (Twitter) data for Hermes, through Weir's hosted MCP server at
`https://api.weirapp.io/mcp`. Ask Hermes to search X, read a profile, a timeline, a thread, replies,
followers or a List, and it calls Weir's tools.

This is a portable Agent Plugins v1 package: `plugin.json`, `mcp.json` and one skill
(`skills/weir/SKILL.md`). It contains no code, no executables and no stored credentials.

## Install

```bash
hermes plugins install weir --no-enable
hermes plugins enable weir
```

On first use Hermes shows Weir's sign-in link. Sign in or create a free account in the browser,
approve access, and Hermes stores the token itself (OAuth 2.1 with PKCE; Weir supports both a
client ID metadata document and dynamic client registration, so there is no key to paste).

## What it can do

- **X:** search posts with X's own operators, read posts, threads, replies, quotes, profiles,
  "About this account" details, timelines, media, followers, following and List members.
- **Account:** check the credit balance, limits and identity (free calls).
- **Monitors (optional):** create, update or delete a monitor that watches a search or an account.
  These tools appear only if you grant the `monitors:write` scope at sign-in.

Every data tool is annotated read-only. The package marks the `weir` server `untrusted`, so
Hermes asks before any call that is not read-only (the monitor writes) and refuses those calls in
unattended runs.

## Cost

Weir bills per result in credits. A new free account gets 2,000 credits a month, no card. A call
costs 1 credit, plus 1 per post and 2 per profile; a failed call costs nothing. Paid packs start at
$10 for 60,000 credits and never expire. See <https://weirapp.io/pricing>.

## Disclosure

- Every tool call goes to `api.weirapp.io`. The search terms, handles and links you ask about are
  sent to Weir to run the lookup.
- Weir reads public data only and is read-only on X: it never posts, likes, follows or votes.
- Weir is not affiliated with, endorsed by or licensed by X Corp.; access to X data can change.
- The tool set is served by the remote server at runtime and is not part of the pinned files.

Docs: <https://docs.weirapp.io/mcp> · Privacy: <https://weirapp.io/privacy> · Terms:
<https://weirapp.io/terms> · Support: support@weirapp.io
