**Twitter (X) Scraper** saves public X data to a table: tweets from any search, keyword, hashtag, user or link, plus **profiles, followers, following and replies**. You need **no X account, no login, no cookies and no proxies**. Type `from:NASA`, press **Start**, and download the results as Excel, CSV or JSON.

You pay per saved result and nothing else. On Apify's free plan you can try it with **20 results per run, 10 runs a day**.

## What can this Twitter (X) Scraper do?

| You want | Fill in | "What to get" |
| --- | --- | --- |
| Tweets by keyword, hashtag, phrase or any X search operator | **Search queries** | Automatic |
| The latest tweets of one or many accounts | **Usernames** | Automatic |
| Tweets you already have links or ids for | **Post links or ids** | Automatic |
| Profiles: bio, followers, post count, join date | **Usernames** | Profiles |
| The followers of an account | **Usernames** | Followers |
| The accounts someone follows | **Usernames** | Following |
| The replies under a tweet | **Post links or ids** | Replies to posts |

With **Automatic**, every field you fill in runs in one go: searches first, then usernames, then links.

- **Full text.** Long posts come back in full, never cut off.
- **All the counts.** Likes, reposts, replies, quotes, views and bookmarks.
- **Filters without learning X's search language.** Dates, language, minimum likes, only images, no replies, and more.
- **Your spending limit is respected.** Set a maximum cost for a run, and the scraper stops when it is reached.
- **The Apify platform around it.** Run it on a schedule, call it from the API, or send results to Google Sheets, Slack, Make, Zapier, n8n or a webhook. AI agents can use it through the Apify MCP server.

## How to scrape Twitter (X), step by step

1. Open the scraper and fill in one field, for example `from:NASA artemis` in **Search queries**.
2. Set **Max results in this run**.
3. Press **Start**.
4. When the run is done, open the **Output** tab and export the table as Excel, CSV, JSON, XML or HTML.

## How much does it cost to scrape Twitter (X)?

You pay for each result that is saved: a tweet, a reply or an account. There is no subscription, and platform usage is included. The current price per 1,000 results is on the **Pricing** tab.

- 100 tweets, 100 profiles and 100 followers all cost the same: 100 results.
- Nothing is charged for searches that find nothing, for accounts that do not exist, or for results that could not be fetched.
- To cap the cost of a run, set **Maximum cost per run** in the run options. The scraper stops at that amount.

### Is it free to try?

Yes. On Apify's free plan, each run returns up to 20 results, 10 runs a day. On any paid Apify plan, one run returns up to 10,000 results and there is no daily limit.

## Input

Fill in at least one of the first three fields. Everything else is optional.

| Field | What it does |
| --- | --- |
| `searchTerms` | One search per line, up to 200 characters each |
| `usernames` | `NASA`, `@NASA`, `https://x.com/NASA`, or a numeric user id |
| `postUrls` | Links to posts, or numeric post ids |
| `mode` | `auto` (default), `search`, `user_posts`, `profiles`, `followers`, `following`, `replies` or `post` |
| `maxItems` | Most results in the whole run. Default 100, at most 10,000 |
| `maxItemsPerTarget` | Most results for each query, username or post |
| `sort` | `latest` (default) or `top` |
| `startDate`, `endDate` | First and last day, such as `2026-12-01`. Both days are included, in UTC |
| `language`, `author`, `mentioning` | Such as `en`, `NASA`, `SpaceX` |
| `minLikes`, `minReposts`, `minReplies` | Lowest counts a post must have |
| `excludeReplies`, `excludeReposts`, `onlyImage`, `onlyVideo` | `true` or `false` |
| `repliesSort` | `latest`, `relevance` or `likes`, for replies |

### Input examples

**Tweets about a topic**, in English, with at least 100 likes, from the first half of December:

```json
{
  "searchTerms": ["artemis moon", "#Artemis"],
  "language": "en",
  "minLikes": 100,
  "startDate": "2026-12-01",
  "endDate": "2026-12-15",
  "maxItems": 500
}
```

**The latest tweets of several accounts**, up to 100 from each:

```json
{ "usernames": ["NASA", "SpaceX", "esa"], "maxItemsPerTarget": 100, "maxItems": 300 }
```

**Profiles:**

```json
{ "mode": "profiles", "usernames": ["XDevelopers", "https://x.com/NASA"] }
```

**Followers** of one account:

```json
{ "mode": "followers", "usernames": ["XDevelopers"], "maxItems": 1000 }
```

**Replies to a tweet**, most liked first:

```json
{ "mode": "replies", "postUrls": ["https://x.com/NASA/status/1234567890123456789"], "repliesSort": "likes", "maxItems": 300 }
```

### Search operators that work

| Operator | Finds |
| --- | --- |
| `from:NASA` | Posts by @NASA |
| `to:NASA` | Replies to @NASA |
| `@NASA` | Posts that mention @NASA |
| `"moon landing"` | The exact phrase |
| `moon OR mars` | Either word |
| `moon -mars` | The first word without the second |
| `#Artemis`, `$TSLA` | A hashtag, a cashtag |
| `lang:es` | Posts in Spanish |
| `since:2026-12-01 until:2026-12-15` | Posts from those days, both included |
| `min_faves:100`, `min_retweets:20` | At least 100 likes, 20 reposts |
| `filter:images`, `filter:videos`, `filter:links` | Posts with images, video or links |
| `-filter:replies` | No replies |
| `url:nasa.gov` | Posts that link to a site |
| `conversation_id:1234567890123456789` | Posts in one conversation |

## Output

Each result is one row. A flat set of fields comes first, so tables and spreadsheets read well. The nested fields follow.

- **Posts and replies:** `type`, `id`, `url`, `text`, `createdAt`, `lang`, `authorUsername`, `authorName`, `authorId`, `likeCount`, `retweetCount`, `replyCount`, `quoteCount`, `viewCount`, `bookmarkCount`, `isReply`, `isRetweet`, `isQuote`, then `author`, `media`, `entities`, `article`, `quotedPost`, `retweetedPost`, `conversationId` and `inReplyToId`.
- **Accounts:** `type`, `id`, `username`, `name`, `url`, `createdAt`, `description`, `location`, `followersCount`, `followingCount`, `statusesCount`, `likeCount`, `verified`, `protected`, then `profileImageUrl`, `profileBannerUrl` and `pinnedPostIds`.
- **Every row** also has `mode` and `target`: the query, username or post id that produced it.

A tweet, from a run on 22 December 2026:

```json
{
  "type": "post",
  "id": "2135391832578126157",
  "url": "https://x.com/NASA/status/2135391832578126157",
  "text": "Pause your scrolling and space out 🌌\n\nTake a moment to enjoy ultra-high-definition views of @NASARoman’s first images and some chill tunes. Make the moment last with the full version: https://t.co/D5LgShipfj https://t.co/4G9USbIVi2",
  "createdAt": "2026-12-22T15:07:41.000Z",
  "lang": "en",
  "authorUsername": "NASA",
  "authorName": "NASA",
  "authorId": "11348282",
  "likeCount": 2649,
  "retweetCount": 548,
  "replyCount": 121,
  "quoteCount": 72,
  "viewCount": 626795,
  "bookmarkCount": 421,
  "isReply": false,
  "isRetweet": false,
  "isQuote": false,
  "conversationId": "2135391832578126157",
  "inReplyToId": null,
  "author": {
    "id": "11348282",
    "username": "NASA",
    "name": "NASA",
    "verified": true,
    "followersCount": 92017127,
    "profileImageUrl": "https://pbs.twimg.com/profile_images/1321163587679784960/0ZxKlEKB_normal.jpg"
  },
  "media": [
    {
      "id": "2135391728106418176",
      "type": "video",
      "url": "https://video.twimg.com/amplify_video/2135391728106418176/vid/avc1/1920x1080/D4BX5rt7PiaDpNdM.mp4?tag=16",
      "previewImageUrl": "https://pbs.twimg.com/media/HaJvjfLXQAAkTQd.jpg"
    }
  ],
  "entities": {
    "hashtags": [],
    "mentions": [
      "NASARoman"
    ],
    "urls": [
      "https://youtu.be/VsuJ_HCfFUQ"
    ]
  },
  "article": null,
  "quotedPost": null,
  "retweetedPost": null,
  "mode": "user_posts",
  "target": "NASA"
}
```

An account:

```json
{
  "type": "user",
  "id": "2244994945",
  "username": "XDevelopers",
  "name": "Developers",
  "url": "https://x.com/XDevelopers",
  "createdAt": "2013-12-14T04:35:55.000Z",
  "description": "The voice of the X Dev team and your official source for updates, news, and events, related to the X API.",
  "location": "127.0.0.1",
  "followersCount": 694892,
  "followingCount": 766,
  "statusesCount": 4397,
  "likeCount": 2767,
  "verified": true,
  "protected": false,
  "profileImageUrl": "https://pbs.twimg.com/profile_images/1683501992314798080/xl1POYLw_normal.jpg",
  "profileBannerUrl": "https://pbs.twimg.com/profile_banners/2244994945/1796787750",
  "pinnedPostIds": ["2019881223666233717"],
  "mode": "profiles",
  "target": "XDevelopers"
}
```

Good to know:

- Ids are text, because X ids are too long for a number in Excel or JavaScript.
- An empty count means X did not show it. It does not mean zero.
- Times are UTC.
- In a repost, `text` starts with `RT @user:` and the full original is in `retweetedPost`.
- The run's key-value store has a `SUMMARY` record: results for each input, and what was skipped.

## Coming from another X scraper?

An input you already have usually works as it is. These field names of other X (Twitter) scrapers are understood: `twitterContent`, `query`, `twitterHandles`, `startUrls` (links to searches, hashtags, profiles or posts), `tweetIDs`, `queryType`, `maxTweets`, `tweetLanguage`, `start`, `end`, `minimumFavorites`, `minimumRetweets` and `minimumReplies`.

The Kaito actors for X are no longer in the Store. What they did is here: advanced search is a **search query**, user tweets are **Usernames**, and user info, followers, followings, replies and tweets by id each have their own option. The main differences in the output are `author.username` in place of `author.userName`, times in ISO format, `likeCount`-style names for all counts, and `quotedPost` and `retweetedPost` in place of `quoted_tweet` and `retweeted_tweet`.

## Limits

- **Public data only.** Posts and followers of private accounts are not available. Deleted and suspended content is not either.
- **Read-only.** It cannot post, like, follow or send messages.
- **X shows about the last 800 posts of an account's timeline.** For older posts, search `from:username until:2025-12-31` and move the date back.
- **Followers come in X's own order**, mostly newest first.
- **A run is a snapshot.** To follow a topic, put the scraper on an Apify schedule.
- **At most 10,000 results per run.** For more, start several runs with different dates or queries.

## FAQ

### Do I need an X (Twitter) account or an API key?

No. You need only an Apify account.

### Is it legal to scrape Twitter (X)?

The scraper collects only data that is publicly visible. Posts and profiles can contain personal data, which is protected by laws such as the GDPR in the EU. Collect it only if you have a legitimate reason, and ask a lawyer if you are not sure.

### Why did I get fewer results than I asked for?

X had no more to show for that search or account. Try a wider date range, fewer filters or a second query. The log and the `SUMMARY` record give the reason for each input.

### Can I use it from Python, JavaScript or an AI agent?

Yes. The **API** tab has ready-made code for Python, JavaScript, the command line and the Apify MCP server.

### Which data leaves my Apify account?

Your search queries, usernames and links go to the service that fetches the public posts. To share the free runs fairly, the run also sends a one-way code made from your Apify user id. Your name, email and Apify token are never sent.

### Something does not work. What now?

Open an issue in the **Issues** tab with the run id. Ideas and requests are welcome there too.

This Actor is not affiliated with X Corp.
