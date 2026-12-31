# This page has moved: weirapp/x-twitter-mcp

The X (Twitter) MCP server of [Weir](https://weirapp.io) now lives at
**https://github.com/weirapp/x-twitter-mcp**: setup for every client, plugins for Claude Code and
Codex, the agent skill, the command line and the docs.

The address of the server itself has not changed. If you connected it by hand, there is nothing to do:

```
https://api.weirapp.io/mcp
```

## If you installed the Claude Code plugin from here

It keeps working. To get updates, change to the new address once:

```
/plugin marketplace remove weir
/plugin marketplace add weirapp/x-twitter-mcp
/plugin install weir@weirapp
```

Questions: support@weirapp.io
