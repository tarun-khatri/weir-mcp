# Quickstart

> Part of the Weir docs for public X (Twitter) data. Copied from https://docs.weirapp.io/quickstart on 23 December 2026. That page is always the current version.

A working search in five minutes. No card.

Using an AI agent? You may not need a key at all: [connect it with MCP](https://docs.weirapp.io/mcp).

## 1. Get a key

Create one under [API keys](https://weirapp.io/dashboard/keys). It is shown once.

```bash
export WEIR_API_KEY="weir_live_..."
```

A key is a bearer credential: whoever holds it spends your credits. Keep it out of browser code
and public repositories.

## 2. Make a request

```bash
curl --request POST \
  --url https://api.weirapp.io/v1/x/search \
  --header "Authorization: Bearer $WEIR_API_KEY" \
  --header 'Content-Type: application/json' \
  --data '{"query":"from:NASA filter:media","limit":10}'
```

`query` takes words and X's own search operators (`from:`, `filter:`, `min_faves:`). The same
request in Python and Node.js, with its output: [Search X posts](https://docs.weirapp.io/examples/search-x-posts).

## 3. Read the response

```json
{
  "data": [
    {
      "id": "2114801524358406570",
      "text": "The @NASAWebb telescope recently spotted stars brewing in this cosmic cauldron…",
      "url": "https://x.com/NASA/status/2114801524358406570",
      "author": { "id": "11348282", "username": "NASA", "name": "NASA", "verified": true },
      "likeCount": 6156,
      "retweetCount": 810,
      "replyCount": 234,
      "viewCount": 1312829,
      "createdAt": "2026-10-26T19:29:09.000Z"
    }
  ],
  "meta": { "requestId": "req_…", "nextCursor": "…" }
}
```

`data` is a plain array of posts, in X's own field names (shortened here).
[Response shapes](https://docs.weirapp.io/response-shapes) lists the rest. `meta.nextCursor` gets you the next page.

## 4. Check what it cost

Every response carries the charge:

```
x-credits-charged: 11
x-credits-remaining: 1989
```

Ten X posts cost 11 credits: 1 for the call and 1 per post. Every
[reference page](https://docs.weirapp.io/reference/x/searchX) states its price, and a failed call costs nothing.

## Next

- [Authentication](https://docs.weirapp.io/authentication). Scope a key before it goes near production.
- [Errors](https://docs.weirapp.io/errors). `402` and `429` need opposite responses.
- [Response shapes](https://docs.weirapp.io/response-shapes). Every field of a post, and the ones that can be null.

Docs: https://docs.weirapp.io · Pricing: https://weirapp.io/pricing · Not affiliated with X Corp.
