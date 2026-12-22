import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ErrorKind, WeirClient, WeirError } from '../src/client.js';
import { MAX_RESULTS_PER_RUN, normalizeInput } from '../src/input.js';
import {
    flattenPost,
    flattenUser,
    groupProfileTargets,
    MAX_EMPTY_PAGES,
    pagedRequest,
    runJobs,
    walkPages,
} from '../src/modes.js';
import { apiError, memorySink, page, postId, posts, quietLog, recordingSleep, scriptedFetch, users } from './helpers.js';

function setup(steps) {
    const scripted = scriptedFetch(steps);
    const { sleep } = recordingSleep();
    const client = new WeirClient({ apiKey: 'weir_test_key', fetch: scripted.fetch, sleep });
    return { client, calls: scripted.calls, remaining: scripted.remaining };
}

/** Runs an input the way src/main.js does: the sink carries the run's own limit. */
async function run(client, raw, { maxCharge } = {}) {
    const input = normalizeInput(raw);
    const sink = memorySink({ maxResults: Math.min(input.maxItems, MAX_RESULTS_PER_RUN), maxCharge });
    const summary = await runJobs({ client, input, sink, log: quietLog });
    return { summary, sink };
}

function withoutCursor(body) {
    const { cursor, ...rest } = body;
    return rest;
}

// ---------- request building ----------

test('search: page 2 repeats page 1 exactly, plus the cursor', () => {
    const make = pagedRequest('search', 'from:NASA artemis', { maxItems: 30, sort: 'top' });
    const first = make(undefined);
    const second = make('cursor_1');
    assert.equal(first.method, 'POST');
    assert.equal(first.path, '/v1/x/search');
    assert.deepEqual(first.body, { query: 'from:NASA artemis', sort: 'top', limit: 30 });
    assert.deepEqual(second.body, { query: 'from:NASA artemis', sort: 'top', limit: 30, cursor: 'cursor_1' });
    assert.deepEqual(withoutCursor(second.body), first.body);
    assert.equal(pagedRequest('search', 'q', { maxItems: 5000 })(undefined).body.limit, 100, 'the API maximum');
});

test('user posts: limit at most 20, the same on every page; the username is path-encoded', () => {
    const make = pagedRequest('user_posts', 'NASA', { maxItems: 500 });
    assert.deepEqual(make(undefined), { method: 'GET', path: '/v1/x/users/NASA/posts', query: { limit: 20, cursor: undefined } });
    assert.deepEqual(make('c2').query, { limit: 20, cursor: 'c2' });
    assert.equal(pagedRequest('user_posts', 'NASA', { maxItems: 7 })(undefined).query.limit, 7);
});

test('followers and following send no limit', () => {
    assert.deepEqual(pagedRequest('followers', 'NASA', { maxItems: 1000 })('c'), { method: 'GET', path: '/v1/x/users/NASA/followers', query: { cursor: 'c' } });
    assert.deepEqual(pagedRequest('following', '11348282', { maxItems: 10 })(undefined), { method: 'GET', path: '/v1/x/users/11348282/following', query: { cursor: undefined } });
});

test('replies: sort and limit on the replies endpoint', () => {
    const make = pagedRequest('replies', '1870000000000000001', { maxItems: 250, repliesSort: 'likes' });
    assert.deepEqual(make('c'), { method: 'GET', path: '/v1/x/posts/1870000000000000001/replies', query: { sort: 'likes', limit: 100, cursor: 'c' } });
});

test('profiles: usernames one by one, runs of ids batched by 100, input order kept', () => {
    const ids = Array.from({ length: 150 }, (_, i) => String(1000 + i));
    const groups = groupProfileTargets(['NASA', ...ids, 'XDevelopers', '42']);
    assert.equal(groups.length, 5);
    assert.deepEqual(groups[0], { user: 'NASA' });
    assert.equal(groups[1].ids.length, 100);
    assert.equal(groups[2].ids.length, 50);
    assert.deepEqual(groups[3], { user: 'XDevelopers' });
    assert.deepEqual(groups[4], { ids: ['42'] });
});

// ---------- flattening ----------

test('a post keeps every field, with a stable flat subset first', () => {
    const [raw] = posts(1);
    raw.quotedPost = { id: '1', text: 'quoted' };
    const row = flattenPost(raw, { mode: 'search', target: 'from:NASA' });
    assert.deepEqual(Object.keys(row).slice(0, 7), ['type', 'id', 'url', 'text', 'createdAt', 'lang', 'authorUsername']);
    assert.equal(row.type, 'post');
    assert.equal(row.authorUsername, 'NASA');
    assert.equal(row.authorId, '11348282');
    assert.equal(row.likeCount, 1);
    assert.equal(row.isQuote, true);
    assert.equal(row.isRetweet, false);
    assert.deepEqual(row.author, raw.author, 'the nested author is kept');
    assert.deepEqual(row.entities, raw.entities);
    assert.equal(row.mode, 'search');
    assert.equal(row.target, 'from:NASA');
    const clash = flattenPost({ ...raw, type: 'tweet' }, { mode: 'post', target: raw.id });
    assert.equal(clash.type, 'post', 'flat fields win over a field of the same name');
});

test('an account keeps every field, with a stable flat subset first', () => {
    const [raw] = users(1);
    const row = flattenUser(raw, { mode: 'followers', target: 'NASA' });
    assert.equal(row.type, 'user');
    assert.equal(row.username, 'account_1');
    assert.equal(row.followersCount, 1);
    assert.equal(row.protected, false);
    assert.deepEqual(row.pinnedPostIds, []);
    assert.equal(row.target, 'NASA');
});

// ---------- pagination ----------

test('search follows nextCursor, keeps the request identical, and trims to maxItems', async () => {
    const { client, calls } = setup([page(posts(20, 1), 'c1'), page(posts(20, 21), 'c2'), page(posts(20, 41), 'c3')]);
    const { summary, sink } = await run(client, { searchTerms: ['from:NASA'], maxItems: 30 });
    assert.equal(calls.length, 2, 'stops as soon as maxItems is reached');
    assert.deepEqual(calls[0].body, { query: 'from:NASA', sort: 'latest', limit: 30 });
    assert.deepEqual(calls[1].body, { query: 'from:NASA', sort: 'latest', limit: 30, cursor: 'c1' });
    assert.equal(sink.rows.length, 30);
    assert.equal(summary.results, 30);
    assert.equal(summary.targets[0].reason, 'stopped');
    assert.equal(summary.stopReason, 'max_results');
    assert.equal(sink.rows[29].id, postId(30));
});

test('a null nextCursor ends the target before maxItems', async () => {
    const { client, calls } = setup([page(posts(20, 1), 'c1'), page(posts(5, 21), null)]);
    const { summary } = await run(client, { mode: 'user_posts', usernames: ['NASA'], maxItems: 100 });
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1].query, { limit: '20', cursor: 'c1' });
    assert.equal(summary.results, 25);
    assert.equal(summary.targets[0].reason, 'end');
});

test('an empty page with a cursor is not the end', async () => {
    const { client, calls } = setup([page([], 'c1'), page(posts(3, 1), null)]);
    const { sink } = await run(client, { searchTerms: ['#rare'], maxItems: 10 });
    assert.equal(calls.length, 2);
    assert.equal(sink.rows.length, 3);
});

test(`${MAX_EMPTY_PAGES} empty pages in a row end the target`, async () => {
    const steps = Array.from({ length: MAX_EMPTY_PAGES + 3 }, (_, i) => page([], `c${i + 1}`));
    const { client, calls } = setup(steps);
    const { summary } = await run(client, { searchTerms: ['#nothing'] });
    assert.equal(calls.length, MAX_EMPTY_PAGES);
    assert.equal(summary.targets[0].reason, 'empty_pages');
});

test('a repeated cursor ends the target instead of looping', async () => {
    const { client, calls } = setup([page(posts(2, 1), 'same'), page(posts(2, 3), 'same'), page(posts(2, 5), 'same')]);
    const { summary } = await run(client, { searchTerms: ['loop'] });
    assert.equal(calls.length, 2);
    assert.equal(summary.results, 4);
    assert.equal(summary.targets[0].reason, 'repeated_cursor');
});

test('posts already seen in the target are dropped', async () => {
    const { client } = setup([page(posts(3, 1), 'c1'), page(posts(3, 2), null)]);
    const { sink } = await run(client, { searchTerms: ['dupes'] });
    assert.deepEqual(sink.rows.map((row) => row.id), [postId(1), postId(2), postId(3), postId(4)]);
});

test('walkPages stops at its page cap', async () => {
    const steps = Array.from({ length: 10 }, (_, i) => page(posts(1, i + 1), `c${i + 1}`));
    const { client, calls } = setup(steps);
    const outcome = await walkPages({
        client,
        makeRequest: pagedRequest('search', 'q', { maxItems: 100 }),
        maxItems: 100,
        maxPages: 3,
        onItems: async (items) => ({ accepted: items.length, stop: false }),
    });
    assert.equal(calls.length, 3);
    assert.deepEqual(outcome, { collected: 3, pages: 3, reason: 'page_cap' });
});

test('maxItemsPerTarget applies to each username', async () => {
    const { client, calls } = setup([page(users(70, 1), 'c1'), page(users(70, 101), 'c2')]);
    const { summary, sink } = await run(client, { mode: 'followers', usernames: ['NASA', 'XDevelopers'], maxItems: 500, maxItemsPerTarget: 50 });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].path, '/v1/x/users/NASA/followers');
    assert.equal(calls[1].path, '/v1/x/users/XDevelopers/followers');
    assert.deepEqual(calls[0].query, {}, 'no limit and no cursor on the first page');
    assert.equal(summary.results, 100);
    assert.deepEqual(summary.targets.map((target) => target.results), [50, 50]);
    assert.ok(sink.rows.every((row) => row.type === 'user'));
    assert.equal(sink.rows[0].target, 'NASA');
    assert.equal(sink.rows[99].target, 'XDevelopers');
});

test(`a run never returns more than ${MAX_RESULTS_PER_RUN} results`, async () => {
    const steps = Array.from({ length: 101 }, (_, i) => page(posts(100, i * 100 + 1), `c${i + 1}`));
    const { client, calls } = setup(steps);
    const { summary, sink } = await run(client, { searchTerms: ['one', 'two'], maxItems: 10_000 });
    assert.equal(summary.results, MAX_RESULTS_PER_RUN);
    assert.equal(sink.rows.length, MAX_RESULTS_PER_RUN);
    assert.equal(calls.length, 100, 'the second query is never sent');
    assert.ok(calls.every((call) => call.body.query === 'one'));
});

test('maxItems is the total of the run, not of each query', async () => {
    const { client, calls } = setup([page(posts(20, 1), null), page(posts(20, 21), 'c1')]);
    const { summary, sink } = await run(client, { searchTerms: ['one', 'two', 'three'], maxItems: 30 });
    assert.equal(calls.length, 2, 'the third query is never sent');
    assert.equal(calls[1].body.limit, 10, 'the second query asks only for what is left');
    assert.equal(sink.rows.length, 30);
    assert.deepEqual(summary.targets.map((target) => target.results), [20, 10]);
    assert.equal(summary.stopReason, 'max_results');
});

test('automatic mode runs searches, then usernames, then post links', async () => {
    const { client, calls } = setup([page(posts(2, 1), null), page(posts(3, 11), null), page(posts(1, 21), null)]);
    const { summary, sink } = await run(client, { searchTerms: ['#Artemis'], usernames: ['NASA'], postUrls: [postId(21)], maxItems: 50 });
    assert.deepEqual(calls.map((call) => call.path), ['/v1/x/search', '/v1/x/users/NASA/posts', '/v1/x/posts']);
    assert.deepEqual(summary.targets.map((target) => target.mode), ['search', 'user_posts', 'post']);
    assert.deepEqual(sink.rows.map((row) => row.mode), ['search', 'search', 'user_posts', 'user_posts', 'user_posts', 'post']);
    assert.equal(summary.stopReason, null);
});

test('the maximum charge stops the run without further requests', async () => {
    const { client, calls } = setup([page(posts(20, 1), 'c1'), page(posts(20, 21), 'c2'), page(posts(20, 41), 'c3')]);
    const { summary, sink } = await run(client, { searchTerms: ['a', 'b'], maxItems: 100 }, { maxCharge: 25 });
    assert.equal(sink.rows.length, 25);
    assert.equal(summary.results, 25);
    assert.equal(summary.stopReason, 'charge_limit');
    assert.equal(calls.length, 2);
});

// ---------- lookups ----------

test('profiles: one call per username, ids in one batch call, not-found ids noted', async () => {
    const [profile] = users(1);
    const { client, calls } = setup([
        json200(profile),
        json200(users(2, 10), { notFound: ['999'] }),
    ]);
    const { summary, sink } = await run(client, { mode: 'profiles', usernames: ['XDevelopers', '5010', '5011', '999'] });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].path, '/v1/x/users/XDevelopers');
    assert.equal(calls[1].path, '/v1/x/users');
    assert.equal(calls[1].query.ids, '5010,5011,999');
    assert.equal(sink.rows.length, 3);
    assert.equal(sink.rows[0].target, 'XDevelopers');
    assert.equal(sink.rows[1].target, '5010');
    assert.equal(summary.results, 3);
    assert.deepEqual(summary.notFound, ['999']);
    assert.equal(summary.skipped, 0);
});

test('post mode: ids in batches of 100; maxItems caps the lookups', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => postId(i + 1));
    const { client, calls } = setup([
        page(posts(100, 1), null),
        page(posts(50, 101), null),
    ]);
    const { summary, sink } = await run(client, { mode: 'post', postUrls: ids, maxItems: 150 });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].query.ids.split(',').length, 100);
    assert.equal(calls[1].query.ids.split(',').length, 50);
    assert.equal(summary.results, 150);
    assert.equal(sink.rows[0].type, 'post');
});

// ---------- errors ----------

test('a 404 skips that username and the run goes on', async () => {
    const { client, calls } = setup([
        apiError(404, 'not_found', 'X user not found.', { details: { reason: 'suspended' } }),
        page(posts(2, 1), null),
    ]);
    const { summary } = await run(client, { mode: 'user_posts', usernames: ['gone_account', 'NASA'] });
    assert.equal(calls.length, 2);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.results, 2);
    assert.equal(summary.targets[0].reason, ErrorKind.NOT_FOUND);
    assert.equal(summary.targets[0].error, 'suspended');
});

test('402 stops the run at once, keeping what was saved', async () => {
    const { client, calls, remaining } = setup([
        page(posts(20, 1), 'c1'),
        apiError(402, 'quota_exceeded', 'This account is out of credits.'),
        page(posts(20, 21), null),
    ]);
    const sink = memorySink();
    await assert.rejects(
        runJobs({ client, input: normalizeInput({ searchTerms: ['a', 'b'], maxItems: 100 }), sink, log: quietLog }),
        (error) => {
            assert.ok(error instanceof WeirError);
            assert.equal(error.kind, ErrorKind.CREDITS);
            assert.equal(error.summary.results, 20);
            return true;
        },
    );
    assert.equal(calls.length, 2);
    assert.equal(remaining(), 1, 'no request after the 402');
    assert.equal(sink.rows.length, 20);
});

test('401 stops the run', async () => {
    const { client, calls } = setup([apiError(401, 'unauthorized', 'Invalid key.'), page([])]);
    await assert.rejects(
        run(client, { mode: 'profiles', usernames: ['NASA', 'XDevelopers'] }),
        (error) => error.kind === ErrorKind.AUTH,
    );
    assert.equal(calls.length, 1);
});

test('three targets in a row failing with 5xx stop the run', async () => {
    const busy = () => apiError(503, 'source_unavailable', 'X is busy.');
    const steps = Array.from({ length: 15 }, busy).concat([page(posts(1, 1), null)]);
    const scripted = scriptedFetch(steps);
    const { sleep, waits } = recordingSleep();
    const client = new WeirClient({ apiKey: 'k', fetch: scripted.fetch, sleep });
    await assert.rejects(
        run(client, { mode: 'user_posts', usernames: ['a1', 'a2', 'a3', 'a4'] }),
        (error) => error.kind === ErrorKind.UNAVAILABLE && error.stoppedRun === true && error.summary.skipped === 3,
    );
    assert.equal(scripted.calls.length, 15, 'five tries for each of three targets, none for the fourth');
    assert.equal(waits.length, 12);
});

function json200(data, meta = {}) {
    return new Response(JSON.stringify({ data, meta: { requestId: 'req_test', ...meta } }), { status: 200, headers: { 'content-type': 'application/json' } });
}
