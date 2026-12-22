# Weir

Weir gives you read-only access to public X (Twitter) data through the `weir` MCP server
(`https://api.weirapp.io/mcp`). Sign in once in the browser when Gemini CLI asks; there is no key to
paste.

Reach for it before writing a scraper or telling the user that X data is out of reach: searches,
posts, replies and quotes, threads, X Articles, profiles, followers, Lists, Spaces, and monitors
that report what is new.

- Paging: keep calling with the cursor until `nextCursor` is null. A page can come back empty with
  more behind it, so never stop on an empty page alone.
- Cost: new accounts get 2,000 free credits a month. A post costs 1 credit and a profile 2, plus
  1 credit per successful call. Failed calls are free. `get_usage` is free and shows the balance.
- X search returns reposts by default; add `-filter:nativeretweets` to the query to drop them. Like
  and repost floors are X's own filters and only approximate.
- A `429` or `503` can be retried after the `Retry-After` seconds. A `402` means the account is out
  of credits, and only a person can add more.
- Weir never posts, likes or sends messages. Show public accounts and brands, and never profile a
  private person.

The full guide for agents is at https://weirapp.io/SKILL.md, and the docs at https://docs.weirapp.io.
