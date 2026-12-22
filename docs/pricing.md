# Weir pricing: X (Twitter) API cost per 1,000 results (December 2026)

Weir is prepaid and billed per result returned, not per request. An X post costs 1 credit, an account in a follower list 1 credit and an X profile 2 credits, plus 1 credit per successful call. Every account gets 2,000 free credits every month with no card, and prepaid packs start at $10 for 60,000 credits and never expire. That is about $0.105 to $0.175 per 1,000 X posts from search.

Prices as of 23 December 2026, in US dollars before sales tax or VAT. The live price page is https://weirapp.io/pricing, and packs are sold at https://weirapp.io/buy.

## Credit packs

| Pack | Credits | Price per 1,000 credits |
| --- | --- | --- |
| $10 | 60,000 | $0.167 |
| $20 | 120,000 | $0.167 |
| $50 | 340,000 | $0.147 |
| $200 | 1,600,000 | $0.125 |
| $1,000 | 10,000,000 | $0.10 |

Packs are bought once and never expire. There is no subscription and no invoice at the end of the month: when the balance runs out, calls stop. The free 2,000 credits arrive with the first call of each month and do not roll over. A pack is spent before them.

## What each result costs

| Result | Credits each | Per 1,000, smallest pack | Per 1,000, largest pack |
| --- | --- | --- | --- |
| X post | 1 | $0.167 | $0.10 |
| X profile | 2 | $0.333 | $0.20 |
| X account in a list (followers, following, reposters, members) | 1 | $0.167 | $0.10 |
| X List | 2 | $0.333 | $0.20 |
| X Space | 2 | $0.333 | $0.20 |

Each successful call also costs 1 credit, even when it returns nothing. It is added to the results, not a floor: a search that returns 20 X posts costs 21 credits, and one that matches nothing costs 1.

## What 1,000 results cost

The per-call credit is included. The smallest and largest packs give the two prices.

| 1,000 of | Fetched as | Credits | At the $10 pack | At the $1,000 pack |
| --- | --- | --- | --- | --- |
| [X posts from search](endpoints/twitter-search-api.md) | 50 calls of about 20 posts | 1,050 | $0.175 | $0.105 |
| [X posts and replies of one account](endpoints/twitter-user-timeline-api.md) | 50 calls of 20 posts, and one profile lookup | 1,052 | $0.175 | $0.105 |
| [X profiles by id](endpoints/twitter-user-lookup-api.md) | 10 calls of 100 ids | 2,010 | $0.335 | $0.201 |
| [X profiles by handle](endpoints/twitter-user-lookup-api.md) | 1,000 calls of one profile | 3,000 | $0.50 | $0.30 |
| [X followers of one account](endpoints/twitter-followers-api.md) | 15 calls of about 70 accounts, and one profile lookup | 1,017 | $0.169 | $0.102 |

The account row reads posts together with replies, because X keeps only the newest 800 or so posts on an account's Posts tab and the newest 3,200 on posts and replies.

## Two worked examples

### 1,000 X posts from search: 1,050 credits

`POST /v1/x/search` costs 1 credit per call plus 1 credit per post, and X serves about 20 posts a page. 1,000 posts are 50 calls: 50 × 1 + 1,000 × 1 = 1,050 credits. That is $0.175 at the $10 pack and $0.105 at the $1,000 pack. The free 2,000 credits cover 95 such pages a month: 1,900 posts.

### 100 X profiles: 201 credits in one call, 300 one per call

`GET /v1/x/users` takes up to 100 numeric ids in one call and costs 1 credit per call plus 2 credits per profile: 1 + 100 × 2 = 201 credits. Fetched one per call with `GET /v1/x/users/{user}`, which also takes a handle, each lookup is 1 + 2 = 3 credits, so 100 profiles cost 100 × 3 = 300 credits. An id that cannot be returned is not billed.

## The price of every endpoint

Read from the `x-weir-billing` extension of the API contract, where each operation publishes its price.

| Endpoint | Price in credits | Documented in |
| --- | --- | --- |
| `POST /v1/x/search` | 1 per call + 1 per X post | [Twitter (X) search API](endpoints/twitter-search-api.md) |
| `GET /v1/x/posts` | 1 per call + 1 per X post | [Get tweet by ID: X (Twitter) post lookup API](endpoints/tweet-lookup-api.md) |
| `GET /v1/x/posts/{id}` | 1 per call + 1 per X post | [Get tweet by ID: X (Twitter) post lookup API](endpoints/tweet-lookup-api.md) |
| `GET /v1/x/posts/{id}/replies` | 1 per call + 1 per X post | [Tweet replies, quotes and reposters API](endpoints/tweet-replies-quotes-reposters-api.md) |
| `GET /v1/x/posts/{id}/thread` | 1 per call + 1 per X post | [X (Twitter) thread API](endpoints/twitter-thread-api.md) |
| `GET /v1/x/posts/{id}/quotes` | 1 per call + 1 per X post | [Tweet replies, quotes and reposters API](endpoints/tweet-replies-quotes-reposters-api.md) |
| `GET /v1/x/posts/{id}/retweeters` | 1 per call + 1 per X account listed | [Tweet replies, quotes and reposters API](endpoints/tweet-replies-quotes-reposters-api.md) |
| `GET /v1/x/posts/{id}/edits` | 1 per call + 1 per X post | [Get tweet by ID: X (Twitter) post lookup API](endpoints/tweet-lookup-api.md) |
| `GET /v1/x/articles/{id}` | 1 per call + 1 per X post | [X (Twitter) Articles API](endpoints/twitter-articles-api.md) |
| `GET /v1/x/posts/{id}/article` | 1 per call + 1 per X post | [X (Twitter) Articles API](endpoints/twitter-articles-api.md) |
| `GET /v1/x/users` | 1 per call + 2 per X profile | [X (Twitter) user lookup API: profiles by handle or id](endpoints/twitter-user-lookup-api.md) |
| `POST /v1/x/users/search` | 1 per call + 1 per X account listed | [X (Twitter) user lookup API: profiles by handle or id](endpoints/twitter-user-lookup-api.md) |
| `GET /v1/x/users/{user}` | 1 per call + 2 per X profile | [X (Twitter) user lookup API: profiles by handle or id](endpoints/twitter-user-lookup-api.md) |
| `GET /v1/x/users/{user}/about` | 1 per call + 2 per X profile | [X (Twitter) account location: About this account API](endpoints/twitter-account-location-api.md) |
| `GET /v1/x/users/{user}/posts` | 1 per call + 2 per X profile + 1 per X post | [Get tweets by user: X (Twitter) user timeline API](endpoints/twitter-user-timeline-api.md) |
| `GET /v1/x/users/{user}/replies` | 1 per call + 2 per X profile + 1 per X post | [Get tweets by user: X (Twitter) user timeline API](endpoints/twitter-user-timeline-api.md) |
| `GET /v1/x/users/{user}/media` | 1 per call + 2 per X profile + 1 per X post | [Get tweets by user: X (Twitter) user timeline API](endpoints/twitter-user-timeline-api.md) |
| `GET /v1/x/users/{user}/highlights` | 1 per call + 2 per X profile + 1 per X post | [Get tweets by user: X (Twitter) user timeline API](endpoints/twitter-user-timeline-api.md) |
| `GET /v1/x/users/{user}/followers` | 1 per call + 2 per X profile + 1 per X account listed | [Twitter followers API and following API](endpoints/twitter-followers-api.md) |
| `GET /v1/x/users/{user}/following` | 1 per call + 2 per X profile + 1 per X account listed | [Twitter followers API and following API](endpoints/twitter-followers-api.md) |
| `GET /v1/x/users/{user}/affiliates` | 1 per call + 2 per X profile + 1 per X account listed | [Twitter followers API and following API](endpoints/twitter-followers-api.md) |
| `GET /v1/x/users/{user}/subscriptions` | 1 per call + 2 per X profile + 1 per X account listed | [Twitter followers API and following API](endpoints/twitter-followers-api.md) |
| `GET /v1/x/lists/{id}` | 1 per call + 2 per X List | [X (Twitter) Lists API](endpoints/twitter-lists-api.md) |
| `GET /v1/x/lists/{id}/members` | 1 per call + 1 per X account listed | [X (Twitter) Lists API](endpoints/twitter-lists-api.md) |
| `GET /v1/x/lists/{id}/posts` | 1 per call + 1 per X post | [X (Twitter) Lists API](endpoints/twitter-lists-api.md) |
| `GET /v1/x/spaces/{id}` | 1 per call + 2 per X Space | [X (Twitter) Spaces API](endpoints/twitter-spaces-api.md) |

## What is free

- The first 2,000 credits of every month, with no card.
- Failed calls. Anything `400` or above costs nothing, including `503`.
- Refused calls. `402` and `429` never charge.
- Creating, listing and triggering monitors and webhooks. A monitor run is billed like the same call made by hand, for the new results it stores.
- Looking at your own account: `GET /v1/usage`, `GET /v1/limits` and `GET /v1/whoami`.

In the contract, 21 of the 47 metered operations are free. They are listed on the [monitors and webhooks](endpoints/monitors-webhooks-api.md) and [account](endpoints/account-usage-limits-api.md) pages.

## Rate limits and tiers

Rate limits, and how many monitors and webhooks an account may keep, rise with what it has bought in total, net of refunds. They never fall because credits were spent or time passed.

| Tier | Lifetime purchases | Requests a minute | Monitors | Webhooks | Hourly monitors |
| --- | --- | --- | --- | --- | --- |
| Free | $0 | 30 | 1 | 1 | No |
| Tier 1 | Any pack | 120 | 10 | 5 | Yes |
| Tier 2 | $100 | 300 | 50 | 25 | Yes |
| Tier 3 | $500 | 600 | 200 | 100 | Yes |

Calls are weighted by the work they do. A search counts as 2 requests and a page of followers as 3, while a single lookup counts as 1.

## When credits run out

Calls return `402` with code `quota_exceeded`. It is not retryable. It clears in two ways only: the month's free credits return on the 1st (UTC), or someone adds credits at https://weirapp.io/buy. Rate limiting is a different code, `429`, and that one is retryable after `Retry-After`.

## Paying and refunds

Card payments are processed by Dodo Payments, the merchant of record. Every pack can also be paid in USDC on Solana, at one USDC per dollar. Within 30 days of purchase, the unused part of a pack can be refunded pro rata.

More detail: [Billing and credits](guides/billing.md). Refund policy: https://weirapp.io/refunds.

Weir reads public data only and is read-only. It is independent and not affiliated with X Corp.

Docs: https://docs.weirapp.io · Pricing: https://weirapp.io/pricing · Not affiliated with X Corp.
