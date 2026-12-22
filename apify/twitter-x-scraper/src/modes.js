/**
 * What each mode asks the data service for, how pages are walked, and how results are flattened.
 * No Apify SDK here: results go to an injected `sink`, so tests can run it with a mocked fetch.
 */

import { ErrorKind, WeirError } from './client.js';
import { isNumericId } from './input.js';

/** Largest page `limit` each endpoint accepts. Followers and following take no limit. */
export const SEARCH_PAGE_LIMIT = 100;
export const USER_POSTS_PAGE_LIMIT = 20;
export const REPLIES_PAGE_LIMIT = 100;
/** Ids per call on GET /v1/x/users?ids= and GET /v1/x/posts?ids=. */
export const BATCH_SIZE = 100;
/** A page can be empty with more behind it; this many empty pages in a row ends the target. */
export const MAX_EMPTY_PAGES = 5;
/** This many targets in a row failing with 5xx or network errors stops the run. */
export const MAX_UNAVAILABLE_IN_A_ROW = 3;

const FATAL_KINDS = new Set([ErrorKind.AUTH, ErrorKind.CREDITS, ErrorKind.RATE_LIMIT, ErrorKind.DAILY_LIMIT]);

const silentLog = { info() {}, warning() {}, debug() {} };

/**
 * Returns `(cursor) => request` for one target of a paged mode.
 *
 * A cursor is bound to the exact request it came from: for search the whole body, `limit`
 * included, and for timelines the `limit` too. So `limit` is chosen once per target and every
 * page repeats the first request with only `cursor` added. Extra results on the last page are
 * trimmed on our side instead.
 */
export function pagedRequest(mode, target, { maxItems, sort = 'latest', repliesSort = 'latest' }) {
    const user = encodeURIComponent(target);
    switch (mode) {
        case 'search': {
            const limit = Math.min(SEARCH_PAGE_LIMIT, maxItems);
            return (cursor) => ({
                method: 'POST',
                path: '/v1/x/search',
                body: { query: target, sort, limit, ...(cursor ? { cursor } : {}) },
            });
        }
        case 'user_posts': {
            const limit = Math.min(USER_POSTS_PAGE_LIMIT, maxItems);
            return (cursor) => ({ method: 'GET', path: `/v1/x/users/${user}/posts`, query: { limit, cursor } });
        }
        case 'followers':
        case 'following':
            return (cursor) => ({ method: 'GET', path: `/v1/x/users/${user}/${mode}`, query: { cursor } });
        case 'replies': {
            const limit = Math.min(REPLIES_PAGE_LIMIT, maxItems);
            return (cursor) => ({
                method: 'GET',
                path: `/v1/x/posts/${encodeURIComponent(target)}/replies`,
                query: { sort: repliesSort, limit, cursor },
            });
        }
        default:
            throw new Error(`Mode "${mode}" is not paged.`);
    }
}

export function profileRequest(user) {
    return { method: 'GET', path: `/v1/x/users/${encodeURIComponent(user)}` };
}

export function usersByIdsRequest(ids) {
    return { method: 'GET', path: '/v1/x/users', query: { ids: ids.join(',') } };
}

export function postsByIdsRequest(ids) {
    return { method: 'GET', path: '/v1/x/posts', query: { ids: ids.join(',') } };
}

export function chunk(values, size) {
    const out = [];
    for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size));
    return out;
}

/**
 * Profiles in input order: usernames one call each, runs of numeric ids batched up to 100 a call.
 */
export function groupProfileTargets(targets, batchSize = BATCH_SIZE) {
    const groups = [];
    let batch = null;
    for (const target of targets) {
        if (isNumericId(target)) {
            if (!batch || batch.ids.length >= batchSize) {
                batch = { ids: [] };
                groups.push(batch);
            }
            batch.ids.push(target);
        } else {
            batch = null;
            groups.push({ user: target });
        }
    }
    return groups;
}

const countOf = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const idOf = (value) => (value === undefined || value === null ? null : String(value));

/**
 * A post with a stable flat subset first, then the nested fields. The flat fields are written last
 * as well, so they keep their meaning even if the service adds a field of the same name.
 */
export function flattenPost(post, { mode, target }) {
    const source = post && typeof post === 'object' ? post : {};
    const author = source.author && typeof source.author === 'object' ? source.author : {};
    const flat = {
        type: 'post',
        id: idOf(source.id),
        url: source.url ?? null,
        text: source.text ?? null,
        createdAt: source.createdAt ?? null,
        lang: source.lang ?? null,
        authorUsername: author.username ?? null,
        authorName: author.name ?? null,
        authorId: idOf(author.id),
        likeCount: countOf(source.likeCount),
        retweetCount: countOf(source.retweetCount),
        replyCount: countOf(source.replyCount),
        quoteCount: countOf(source.quoteCount),
        viewCount: countOf(source.viewCount),
        bookmarkCount: countOf(source.bookmarkCount),
        isReply: Boolean(source.inReplyToId),
        isRetweet: Boolean(source.retweetedPost),
        isQuote: Boolean(source.quotedPost),
    };
    return { ...flat, ...source, ...flat, mode, target };
}

/** An account with a stable flat subset first. */
export function flattenUser(user, { mode, target }) {
    const source = user && typeof user === 'object' ? user : {};
    const flat = {
        type: 'user',
        id: idOf(source.id),
        username: source.username ?? null,
        name: source.name ?? null,
        url: source.url ?? null,
        createdAt: source.createdAt ?? null,
        description: source.description ?? null,
        location: source.location ?? null,
        followersCount: countOf(source.followersCount),
        followingCount: countOf(source.followingCount),
        statusesCount: countOf(source.statusesCount),
        likeCount: countOf(source.likeCount),
        verified: typeof source.verified === 'boolean' ? source.verified : null,
        protected: typeof source.protected === 'boolean' ? source.protected : null,
    };
    return { ...flat, ...source, ...flat, mode, target };
}

/**
 * Follows `meta.nextCursor` until it is null (the only real end), `maxItems` is reached, or a
 * safety valve trips: a cursor seen before, MAX_EMPTY_PAGES empty pages in a row, or a page cap.
 * Items already seen in this target (same id) are dropped.
 *
 * `onItems(items)` receives each page's new items, at most what is still wanted, and resolves
 * to `{ accepted, stop }`.
 */
export async function walkPages({ client, makeRequest, maxItems, onItems, label = 'target', log = silentLog, maxEmptyPages = MAX_EMPTY_PAGES, maxPages }) {
    const pageCap = maxPages ?? Math.ceil(maxItems / 5) + 10;
    const seenIds = new Set();
    const seenCursors = new Set();
    let cursor;
    let pages = 0;
    let collected = 0;
    let emptyInARow = 0;

    while (collected < maxItems) {
        if (pages >= pageCap) return { collected, pages, reason: 'page_cap' };
        const { data, meta } = await client.request(makeRequest(cursor));
        pages += 1;

        const fresh = [];
        for (const item of Array.isArray(data) ? data : []) {
            const id = idOf(item?.id);
            if (id !== null) {
                if (seenIds.has(id)) continue;
                seenIds.add(id);
            }
            fresh.push(item);
        }

        const wanted = fresh.slice(0, maxItems - collected);
        if (wanted.length > 0) {
            const { accepted, stop } = await onItems(wanted);
            collected += accepted;
            log.info(`${label}: ${collected}/${maxItems} (page ${pages}).`);
            if (stop) return { collected, pages, reason: 'stopped' };
        } else {
            log.debug(`${label}: page ${pages} had no new results.`);
        }

        emptyInARow = fresh.length === 0 ? emptyInARow + 1 : 0;
        const next = meta?.nextCursor ?? null;
        if (!next) return { collected, pages, reason: 'end' };
        if (collected >= maxItems) break;
        if (seenCursors.has(next)) return { collected, pages, reason: 'repeated_cursor' };
        if (emptyInARow >= maxEmptyPages) return { collected, pages, reason: 'empty_pages' };
        seenCursors.add(next);
        cursor = next;
    }
    return { collected, pages, reason: 'max_items' };
}

const END_REASONS = {
    end: 'no more results',
    max_items: 'reached the number asked for',
    stopped: 'run limit reached',
    repeated_cursor: 'no more results',
    empty_pages: `stopped after ${MAX_EMPTY_PAGES} empty pages in a row`,
    page_cap: 'stopped at the page limit',
    done: 'done',
};

function shorten(text, max = 60) {
    return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

export function labelFor(mode, target) {
    const who = isNumericId(target) ? `user ${target}` : `@${target}`;
    switch (mode) {
        case 'search': return `search "${shorten(target)}"`;
        case 'user_posts': return `${who} posts`;
        case 'profiles': return `${who} profile`;
        case 'followers': return `${who} followers`;
        case 'following': return `${who} following`;
        case 'replies': return `replies to ${target}`;
        default: return target;
    }
}

/**
 * Runs the jobs of one Actor input, one after the other, into one sink.
 *
 * @param {object} options
 * @param {import('./client.js').WeirClient} options.client
 * @param {ReturnType<import('./input.js').normalizeInput>} options.input
 * @param {{ push(rows: object[]): Promise<{accepted: number, stop: boolean, reason?: string}>, capacity(): number, limitReason(): string }} options.sink
 *   Where rows go. `capacity()` is how many more rows the run may still save.
 * @returns {Promise<object>} a summary; fatal errors are re-thrown with `.summary` attached.
 */
export async function runJobs({ client, input, sink, log = silentLog, onProgress = () => {} }) {
    const summary = { results: 0, targets: [], skipped: 0, notFound: [], stopReason: null };
    let unavailableInARow = 0;

    /** True, and the reason is noted, once the run may save nothing more. */
    function full() {
        if (summary.stopReason) return true;
        if (sink.capacity() > 0) return false;
        summary.stopReason = sink.limitReason();
        return true;
    }

    async function emit(items, flatten, mode, targetOf) {
        if (items.length === 0) return { accepted: 0, stop: false };
        const rows = items.map((item) => flatten(item, { mode, target: typeof targetOf === 'function' ? targetOf(item) : targetOf }));
        const { accepted, stop, reason } = await sink.push(rows);
        summary.results += accepted;
        if (stop) summary.stopReason = reason ?? sink.limitReason();
        onProgress(summary);
        return { accepted, stop };
    }

    async function guarded(mode, label, target, work) {
        const record = { mode, target, results: 0, reason: null };
        summary.targets.push(record);
        const before = summary.results;
        try {
            const outcome = await work();
            record.reason = outcome?.reason ?? 'done';
            unavailableInARow = 0;
            log.info(`${label}: ${summary.results - before} result(s), ${END_REASONS[record.reason] ?? record.reason}.`);
        } catch (error) {
            if (!(error instanceof WeirError)) throw error;
            record.reason = error.kind;
            record.error = error.message;
            record.results = summary.results - before;
            if (FATAL_KINDS.has(error.kind)) {
                error.summary = summary;
                throw error;
            }
            summary.skipped += 1;
            if (error.kind === ErrorKind.UNAVAILABLE) {
                unavailableInARow += 1;
                log.warning(`${label}: skipped, X did not answer in time.`);
                if (unavailableInARow >= MAX_UNAVAILABLE_IN_A_ROW) {
                    error.summary = summary;
                    error.stoppedRun = true;
                    throw error;
                }
            } else if (error.kind === ErrorKind.NOT_FOUND) {
                unavailableInARow = 0;
                record.error = error.details?.reason === 'suspended' ? 'suspended' : 'not found, deleted, protected or not public';
                log.warning(`${label}: ${record.error}, skipped.`);
            } else {
                unavailableInARow = 0;
                log.warning(`${label}: ${error.message} Skipped.`);
            }
        }
        record.results = summary.results - before;
    }

    function noteNotFound(meta, what) {
        const missing = Array.isArray(meta?.notFound) ? meta.notFound.map(String) : [];
        if (missing.length === 0) return;
        summary.notFound.push(...missing);
        log.warning(`Not found or not public (${what}): ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ` and ${missing.length - 20} more` : ''}.`);
    }

    /** Lookups cost one call each, so never start more of them than the run may save. */
    function limitTargets(targets) {
        const room = sink.capacity();
        if (targets.length <= room) return targets;
        log.info(`Looking up the first ${room} of ${targets.length} entries.`);
        return targets.slice(0, room);
    }

    for (const { mode, targets } of input.jobs) {
        if (full()) break;
        if (mode === 'profiles') {
            for (const group of groupProfileTargets(limitTargets(targets))) {
                if (full()) break;
                if (group.user) {
                    await guarded(mode, labelFor(mode, group.user), group.user, async () => {
                        const { data } = await client.request(profileRequest(group.user));
                        if (data && typeof data === 'object') await emit([data], flattenUser, mode, group.user);
                        return { reason: 'done' };
                    });
                } else {
                    await guarded(mode, `${group.ids.length} user id(s)`, group.ids.join(','), async () => {
                        const { data, meta } = await client.request(usersByIdsRequest(group.ids));
                        noteNotFound(meta, 'user ids');
                        await emit(Array.isArray(data) ? data : [], flattenUser, mode, (item) => idOf(item?.id));
                        return { reason: 'done' };
                    });
                }
            }
            continue;
        }
        if (mode === 'post') {
            for (const ids of chunk(limitTargets(targets), BATCH_SIZE)) {
                if (full()) break;
                await guarded(mode, `${ids.length} post id(s)`, ids.join(','), async () => {
                    const { data, meta } = await client.request(postsByIdsRequest(ids));
                    noteNotFound(meta, 'post ids');
                    await emit(Array.isArray(data) ? data : [], flattenPost, mode, (item) => idOf(item?.id));
                    return { reason: 'done' };
                });
            }
            continue;
        }
        const flatten = mode === 'followers' || mode === 'following' ? flattenUser : flattenPost;
        for (const target of targets) {
            if (full()) break;
            const maxItems = Math.min(input.maxItemsPerTarget ?? Infinity, sink.capacity());
            const label = labelFor(mode, target);
            await guarded(mode, label, target, () => walkPages({
                client,
                makeRequest: pagedRequest(mode, target, { ...input, maxItems }),
                maxItems,
                label,
                log,
                onItems: (items) => emit(items, flatten, mode, target),
            }));
        }
    }
    return summary;
}
