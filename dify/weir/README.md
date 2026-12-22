# Weir: X (Twitter) data

Read public X (Twitter) data in Dify workflows and agents, with no X account and no X API key. The plugin only reads: it can't post, like or message.

## Tools

| Tool | What it returns |
| --- | --- |
| Search X posts | Posts matching words and filters: accounts, language, minimum likes, dates. X search operators such as `from:` and `min_faves:` work in the query. |
| Get replies to an X post | The replies under one post. |
| Get an X thread | The author's whole chain of posts. |
| Get an account's posts | An account's latest posts. |
| Get an X profile | Bio, location, follower, following and post counts, and the date it joined. |
| Get an account's followers | One page of followers, each with its profile. |

Each tool returns the API's JSON, for workflow nodes, and a short text version, for agents. Post tools take a pasted link as well as an id; account tools take a username, a profile link or an id.

## Setup

1. Sign up at [weirapp.io](https://weirapp.io) and create an API key under Dashboard → Keys. New accounts get 2,000 free credits a month; no card is needed.
2. In Dify, install the plugin, open its settings and paste the key. The plugin checks it with a free call.

Connection: the plugin calls `https://api.weirapp.io` over HTTPS (port 443) and nothing else. A self-hosted Dify needs outbound access to that host.

## Usage examples

**In an agent.** Ask: "What are people on X saying about usage-based pricing this week?" The agent calls **Search X posts**, then **Get replies to an X post** on the posts worth reading, and answers with links.

**In a workflow.** Start → **Search X posts** (`query: "your brand" -from:yourbrand`, `min_likes: 5`) → LLM node ("Group these posts by complaint, praise and question") → End.

**More than one page.** The JSON output has `meta.nextCursor`. Pass it as **Next page** with the other fields unchanged, and stop when it is missing.

## Pricing

Weir is prepaid and charges per result: 1 credit per post or follower, 2 per profile, plus 1 per request. Failed calls are free. Current prices are at [weirapp.io/pricing](https://weirapp.io/pricing).

## Errors

| Message | What to do |
| --- | --- |
| `quota_exceeded` (402) | The month's free credits are used. Wait for the next month or buy a pack. |
| `rate_limit_exceeded` (429) | Too many calls in a short time. Wait a little and run it again. |
| `source_unavailable` (503) | X did not answer. The call was not charged; try again. |

## Privacy

The plugin stores nothing and sends only the tool's inputs and your key to `api.weirapp.io`. See [PRIVACY.md](PRIVACY.md).

## Support

- Source: https://github.com/tarun-khatri/weir-mcp/tree/main/dify/weir
- Docs: https://docs.weirapp.io
- Email: support@weirapp.io

Weir is independent and not affiliated with X.
