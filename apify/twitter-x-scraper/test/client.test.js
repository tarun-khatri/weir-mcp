import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DAILY_LIMIT_REASON, ErrorKind, retryAfterSeconds, USER_AGENT, WeirClient, WeirError } from '../src/client.js';
import { apiError, page, recordingSleep, scriptedFetch } from './helpers.js';

function clientWith(steps, options = {}) {
    const scripted = scriptedFetch(steps);
    const { sleep, waits } = recordingSleep();
    const client = new WeirClient({ apiKey: 'weir_test_key', fetch: scripted.fetch, sleep, ...options });
    return { client, calls: scripted.calls, waits, remaining: scripted.remaining };
}

function withHeaders(response, headers) {
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
}

test('sends the key as a bearer token, a JSON body on POST and the actor user agent', async () => {
    const { client, calls } = clientWith([page([])]);
    await client.request({ method: 'POST', path: '/v1/x/search', body: { query: 'from:NASA', sort: 'latest', limit: 20 } });
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.origin, 'https://api.weirapp.io');
    assert.equal(call.path, '/v1/x/search');
    assert.equal(call.method, 'POST');
    assert.equal(call.headers.authorization, 'Bearer weir_test_key');
    assert.equal(call.headers['content-type'], 'application/json');
    assert.equal(call.headers['user-agent'], USER_AGENT);
    assert.match(USER_AGENT, /^weirapp-apify-actor\/\d+\.\d+\.\d+ \(\+https:\/\/weirapp\.io\)$/);
    assert.deepEqual(call.body, { query: 'from:NASA', sort: 'latest', limit: 20 });
});

test('GET leaves out empty query values and sends no body', async () => {
    const { client, calls } = clientWith([page([])]);
    await client.request({ path: '/v1/x/users/NASA/posts', query: { limit: 20, cursor: undefined, empty: '', none: null } });
    assert.equal(calls[0].method, 'GET');
    assert.deepEqual(calls[0].query, { limit: '20' });
    assert.equal(calls[0].body, undefined);
    assert.equal(calls[0].headers['content-type'], undefined);
});

test('returns data and meta, and totals the credit headers', async () => {
    const { client } = clientWith([
        withHeaders(page([{ id: '1' }], 'c1'), { 'x-credits-charged': '2', 'x-credits-remaining': '1998' }),
        withHeaders(page([{ id: '2' }], null), { 'x-credits-charged': '3', 'x-credits-remaining': '1995' }),
    ]);
    const first = await client.request({ path: '/v1/x/users/NASA/followers' });
    assert.deepEqual(first.data, [{ id: '1' }]);
    assert.equal(first.meta.nextCursor, 'c1');
    await client.request({ path: '/v1/x/users/NASA/followers', query: { cursor: 'c1' } });
    assert.equal(client.stats.requests, 2);
    assert.equal(client.stats.creditsCharged, 5);
    assert.equal(client.stats.creditsRemaining, 1995);
});

test('429 waits Retry-After, capped at 60 s, then continues', async () => {
    const { client, waits, calls } = clientWith([
        apiError(429, 'rate_limit_exceeded', 'Slow down.', { headers: { 'retry-after': '5' } }),
        apiError(429, 'rate_limit_exceeded', 'Slow down.', { headers: { 'retry-after': '600' } }),
        page([{ id: '1' }]),
    ]);
    const result = await client.request({ path: '/v1/x/users/NASA' });
    assert.deepEqual(result.data, [{ id: '1' }]);
    assert.equal(calls.length, 3);
    assert.deepEqual(waits, [5_000, 60_000]);
    assert.equal(client.stats.rateLimitWaits, 2);
});

test('429 without Retry-After uses details.retryAfterSeconds, else a 10 s fallback', async () => {
    const { client, waits } = clientWith([
        apiError(429, 'rate_limit_exceeded', 'Held.', { details: { reason: 'credits_held', retryAfterSeconds: 7 } }),
        apiError(429, 'rate_limit_exceeded', 'Slow down.'),
        page([]),
    ]);
    await client.request({ path: '/v1/x/users/NASA' });
    assert.deepEqual(waits, [7_000, 10_000]);
});

test('429 gives up after 5 waits and never loops forever', async () => {
    const limited = () => apiError(429, 'rate_limit_exceeded', 'Slow down.', { headers: { 'retry-after': '1' } });
    const { client, waits, calls } = clientWith(Array.from({ length: 10 }, limited));
    await assert.rejects(client.request({ path: '/v1/x/users/NASA' }), (error) => {
        assert.ok(error instanceof WeirError);
        assert.equal(error.kind, ErrorKind.RATE_LIMIT);
        assert.equal(error.status, 429);
        return true;
    });
    assert.equal(calls.length, 6, 'the first try plus 5 retries');
    assert.equal(waits.length, 5);
});

test('a daily limit of the person running the Actor stops at once, without waiting', async () => {
    const { client, waits, calls } = clientWith([
        apiError(429, 'rate_limit_exceeded', 'Daily limit.', { details: { reason: DAILY_LIMIT_REASON, retryAfterSeconds: 3600 } }),
        page([]),
    ]);
    await assert.rejects(client.request({ path: '/v1/x/users/NASA' }), (error) => error.kind === ErrorKind.DAILY_LIMIT && error.status === 429);
    assert.equal(calls.length, 1);
    assert.deepEqual(waits, []);
});

test('extra headers go with every request and never replace the key', async () => {
    const { client, calls } = clientWith([page([]), page([])], { headers: { 'x-end-user': 'abc', authorization: 'Bearer other' } });
    await client.request({ path: '/v1/x/users/NASA' });
    await client.request({ path: '/v1/x/users/XDevelopers' });
    assert.deepEqual(calls.map((call) => call.headers['x-end-user']), ['abc', 'abc']);
    assert.deepEqual(calls.map((call) => call.headers.authorization), ['Bearer weir_test_key', 'Bearer weir_test_key']);
});

test('5xx is retried four times with backoff, then reported as unavailable', async () => {
    const busy = () => apiError(503, 'source_unavailable', 'X is busy.');
    const { client, waits, calls } = clientWith([busy(), apiError(500, 'internal_error', 'Oops.'), busy(), busy(), busy(), page([])]);
    await assert.rejects(client.request({ path: '/v1/x/users/NASA' }), (error) => {
        assert.equal(error.kind, ErrorKind.UNAVAILABLE);
        assert.equal(error.status, 503);
        assert.equal(error.message, 'X is busy.');
        return true;
    });
    assert.equal(calls.length, 5);
    assert.deepEqual(waits, [2_000, 4_000, 8_000, 16_000]);
});

test('5xx with Retry-After waits that long (capped at 60 s) and can recover', async () => {
    const { client, waits } = clientWith([
        apiError(503, 'source_unavailable', 'X is busy.', { headers: { 'retry-after': '900' } }),
        page([{ id: '1' }]),
    ]);
    const result = await client.request({ path: '/v1/x/users/NASA' });
    assert.deepEqual(result.data, [{ id: '1' }]);
    assert.deepEqual(waits, [60_000]);
});

test('network failures are retried like 5xx', async () => {
    const { client, waits } = clientWith([new TypeError('fetch failed'), new TypeError('fetch failed'), page([{ id: '1' }])]);
    const result = await client.request({ path: '/v1/x/users/NASA' });
    assert.deepEqual(result.data, [{ id: '1' }]);
    assert.deepEqual(waits, [2_000, 4_000]);

    const failing = clientWith(Array.from({ length: 5 }, () => new TypeError('fetch failed')));
    await assert.rejects(failing.client.request({ path: '/v1/x/users/NASA' }), (error) => error.kind === ErrorKind.UNAVAILABLE);
});

test('a body that fails mid-read is retried like a network failure', async () => {
    const brokenBody = () => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () => { throw new TypeError('terminated'); },
    });
    const { client, waits } = clientWith([brokenBody(), page([{ id: '1' }])]);
    const result = await client.request({ path: '/v1/x/users/NASA' });
    assert.deepEqual(result.data, [{ id: '1' }]);
    assert.deepEqual(waits, [2_000]);

    const failing = clientWith(Array.from({ length: 5 }, brokenBody));
    await assert.rejects(failing.client.request({ path: '/v1/x/users/NASA' }), (error) => error instanceof WeirError && error.kind === ErrorKind.UNAVAILABLE);
});

test('401 is an auth error and is not retried', async () => {
    const { client, calls, waits } = clientWith([apiError(401, 'unauthorized', 'The API key is invalid.')]);
    await assert.rejects(client.request({ path: '/v1/x/users/NASA' }), (error) => {
        assert.equal(error.kind, ErrorKind.AUTH);
        assert.equal(error.status, 401);
        assert.equal(error.message, 'The API key is invalid.');
        return true;
    });
    assert.equal(calls.length, 1);
    assert.equal(waits.length, 0);
});

test('402 is a credits error, is not retried, and keeps the details', async () => {
    const details = { reason: 'insufficient_credits' };
    const { client, calls } = clientWith([apiError(402, 'quota_exceeded', 'This account is out of credits.', { details })]);
    await assert.rejects(client.request({ path: '/v1/x/users/NASA' }), (error) => {
        assert.equal(error.kind, ErrorKind.CREDITS);
        assert.deepEqual(error.details, details);
        return true;
    });
    assert.equal(calls.length, 1);
});

test('404 and 400 are per-target errors and are not retried', async () => {
    const { client, calls } = clientWith([
        apiError(404, 'not_found', 'X user not found.', { details: { reason: 'suspended' } }),
        apiError(400, 'bad_request', 'The pagination cursor is invalid.'),
    ]);
    await assert.rejects(client.request({ path: '/v1/x/users/gone' }), (error) => error.kind === ErrorKind.NOT_FOUND && error.details.reason === 'suspended');
    await assert.rejects(client.request({ path: '/v1/x/search', method: 'POST', body: {} }), (error) => error.kind === ErrorKind.BAD_REQUEST);
    assert.equal(calls.length, 2);
});

test('a non-JSON error body still gives a usable error', async () => {
    const { client } = clientWith([new Response('<html>bad gateway</html>', { status: 403 })]);
    await assert.rejects(client.request({ path: '/v1/x/users/NASA' }), (error) => error.kind === ErrorKind.AUTH && error.message === 'HTTP 403');
});

test('retryAfterSeconds reads seconds, HTTP dates and the body', () => {
    const headers = (value) => new Headers(value === undefined ? {} : { 'retry-after': value });
    assert.equal(retryAfterSeconds(headers('12'), null, 5), 12);
    const now = Date.parse('2026-12-20T10:00:00Z');
    assert.equal(retryAfterSeconds(headers('Sun, 20 Dec 2026 10:00:30 GMT'), null, 5, now), 30);
    assert.equal(retryAfterSeconds(headers(), { details: { retryAfterSeconds: 3 } }, 5), 3);
    assert.equal(retryAfterSeconds(headers('soon'), null, 5), 5);
});
