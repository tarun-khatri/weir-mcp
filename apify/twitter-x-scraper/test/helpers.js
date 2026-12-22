// Shared fakes: a scripted fetch, API responses, sample posts and accounts, a sink and a sleep that records.

export function scriptedFetch(steps) {
    const queue = [...steps];
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
        const parsed = new URL(url);
        calls.push({
            method: options.method ?? 'GET',
            origin: parsed.origin,
            path: parsed.pathname,
            query: Object.fromEntries(parsed.searchParams.entries()),
            headers: options.headers ?? {},
            body: options.body ? JSON.parse(options.body) : undefined,
        });
        if (queue.length === 0) throw new Error(`Unexpected request ${calls.length}: ${options.method ?? 'GET'} ${parsed.pathname}`);
        const next = queue.shift();
        if (next instanceof Error) throw next;
        return typeof next === 'function' ? next() : next;
    };
    return { fetch: fetchImpl, calls, remaining: () => queue.length };
}

export function json(status, body, headers = {}) {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

export function page(items, nextCursor = null, meta = {}) {
    return json(200, { data: items, meta: { count: items.length, nextCursor, requestId: 'req_test', ...meta } });
}

export function apiError(status, code, message, { details, headers = {} } = {}) {
    return json(status, { error: { code, message, ...(details ? { details } : {}) }, meta: { requestId: 'req_test' } }, headers);
}

export function postId(n) {
    return String(2100000000000000000n + BigInt(n));
}

export function posts(count, from = 1) {
    return Array.from({ length: count }, (_, i) => {
        const n = from + i;
        return {
            id: postId(n),
            text: `Post ${n}`,
            lang: 'en',
            createdAt: '2026-12-18T15:04:05.000Z',
            likeCount: n,
            retweetCount: 0,
            replyCount: 0,
            quoteCount: 0,
            viewCount: null,
            bookmarkCount: null,
            conversationId: postId(n),
            inReplyToId: null,
            quotedPost: null,
            retweetedPost: null,
            media: [],
            article: null,
            entities: { hashtags: [], mentions: [], urls: [] },
            author: { id: '11348282', name: 'NASA', username: 'NASA', verified: true, followersCount: 90000000, profileImageUrl: null },
            url: `https://x.com/NASA/status/${postId(n)}`,
        };
    });
}

export function users(count, from = 1) {
    return Array.from({ length: count }, (_, i) => {
        const n = from + i;
        return {
            id: String(5000 + n),
            name: `Account ${n}`,
            username: `account_${n}`,
            description: '',
            location: null,
            followersCount: n,
            followingCount: n,
            statusesCount: n,
            likeCount: n,
            verified: false,
            protected: false,
            pinnedPostIds: [],
            profileImageUrl: null,
            profileBannerUrl: null,
            url: `https://x.com/account_${n}`,
            createdAt: '2020-01-01T00:00:00.000Z',
        };
    });
}

/** Keeps rows in memory. `maxCharge` is how many rows the maximum charge covers, `maxResults` the run's own limit. */
export function memorySink({ maxCharge = Infinity, maxResults = Infinity } = {}) {
    const rows = [];
    return {
        rows,
        get saved() { return rows.length; },
        capacity: () => Math.max(0, Math.min(maxCharge, maxResults) - rows.length),
        limitReason: () => (rows.length >= maxResults ? 'max_results' : 'charge_limit'),
        async push(batch) {
            const room = Math.max(0, Math.min(maxCharge, maxResults) - rows.length);
            const accepted = batch.slice(0, room);
            rows.push(...accepted);
            const stop = rows.length >= Math.min(maxCharge, maxResults);
            return { accepted: accepted.length, stop, ...(stop ? { reason: rows.length >= maxResults ? 'max_results' : 'charge_limit' } : {}) };
        },
    };
}

export function recordingSleep() {
    const waits = [];
    const sleep = async (ms) => { waits.push(ms); };
    return { sleep, waits };
}

export const quietLog = { info() {}, warning() {}, debug() {}, error() {} };
