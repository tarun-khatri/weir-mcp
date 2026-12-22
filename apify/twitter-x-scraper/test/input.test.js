import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_MAX_ITEMS, InputError, MAX_RESULTS_PER_RUN, normalizeInput, parsePostId, parseUsername, sortStartUrls } from '../src/input.js';

const jobsOf = (raw) => normalizeInput(raw).jobs;
const queriesOf = (raw) => jobsOf(raw).find((job) => job.mode === 'search')?.targets;

test('reads usernames, ids and profile links', () => {
    assert.equal(parseUsername('@NASA'), 'NASA');
    assert.equal(parseUsername(' XDevelopers '), 'XDevelopers');
    assert.equal(parseUsername('https://x.com/NASA'), 'NASA');
    assert.equal(parseUsername('https://twitter.com/NASA/status/1870000000000000001?s=20'), 'NASA');
    assert.equal(parseUsername('x.com/XDevelopers'), 'XDevelopers');
    assert.equal(parseUsername('11348282'), '11348282');
    assert.equal(parseUsername(''), null);
    assert.throws(() => parseUsername('not a handle!'), InputError);
    assert.throws(() => parseUsername('https://x.com/i/web/status/1'), InputError);
    assert.throws(() => parseUsername('https://x.com/search?q=NASA'), InputError);
    assert.throws(() => parseUsername('../v1/usage'), InputError);
});

test('reads post ids from links and bare ids', () => {
    assert.equal(parsePostId('https://x.com/NASA/status/1870000000000000001?s=20'), '1870000000000000001');
    assert.equal(parsePostId('https://twitter.com/i/web/status/1870000000000000002'), '1870000000000000002');
    assert.equal(parsePostId('https://x.com/NASA/status/1870000000000000003/photo/1'), '1870000000000000003');
    assert.equal(parsePostId('1870000000000000004'), '1870000000000000004');
    assert.equal(parsePostId('  '), null);
    assert.throws(() => parsePostId('https://x.com/NASA'), InputError);
    assert.throws(() => parsePostId('12345678901234567890'), InputError, 'more than 19 digits');
});

test('defaults: automatic, latest, 100 results, no limit per target', () => {
    const input = normalizeInput({ searchTerms: ['from:NASA artemis'] });
    assert.deepEqual(input.jobs, [{ mode: 'search', targets: ['from:NASA artemis'] }]);
    assert.equal(input.sort, 'latest');
    assert.equal(input.repliesSort, 'latest');
    assert.equal(input.maxItems, DEFAULT_MAX_ITEMS);
    assert.equal(input.maxItemsPerTarget, null);
    assert.deepEqual(input.notes, []);
});

test('the default input of the form gives one search', () => {
    const input = normalizeInput({ searchTerms: ['from:NASA'], mode: 'auto', maxItems: 20, sort: 'latest', excludeReplies: false, excludeReposts: false, onlyImage: false, onlyVideo: false, repliesSort: 'latest', language: '', author: '', minLikes: null });
    assert.deepEqual(input.jobs, [{ mode: 'search', targets: ['from:NASA'] }]);
    assert.equal(input.maxItems, 20);
});

test('automatic mode runs every filled field, in a fixed order', () => {
    assert.deepEqual(jobsOf({ postUrls: ['1870000000000000001'], usernames: ['@NASA'], searchTerms: ['#Artemis'] }), [
        { mode: 'search', targets: ['#Artemis'] },
        { mode: 'user_posts', targets: ['NASA'] },
        { mode: 'post', targets: ['1870000000000000001'] },
    ]);
    assert.throws(() => normalizeInput({}), /Fill in at least one of/);
    assert.throws(() => normalizeInput(null), InputError);
});

test('maxItems is checked and capped at the run limit', () => {
    assert.equal(normalizeInput({ searchTerms: ['a'], maxItems: 250 }).maxItems, 250);
    const capped = normalizeInput({ searchTerms: ['a'], maxItems: 50_000 });
    assert.equal(capped.maxItems, MAX_RESULTS_PER_RUN);
    assert.equal(capped.notes.length, 1);
    assert.equal(normalizeInput({ searchTerms: ['a'], maxItemsPerTarget: 40 }).maxItemsPerTarget, 40);
    assert.throws(() => normalizeInput({ searchTerms: ['a'], maxItems: 0 }), InputError);
    assert.throws(() => normalizeInput({ searchTerms: ['a'], maxItems: 'many' }), InputError);
});

test('each mode says which field it needs when it is empty', () => {
    assert.throws(() => normalizeInput({ mode: 'search' }), /searchTerms/);
    assert.throws(() => normalizeInput({ mode: 'followers' }), /usernames/);
    assert.throws(() => normalizeInput({ mode: 'replies', postUrls: [] }), /postUrls/);
    assert.throws(() => normalizeInput({ mode: 'tweets' }), /Unknown mode/);
    assert.throws(() => normalizeInput({ searchTerms: ['a'], sort: 'oldest' }), /sort/);
});

test('targets are de-duplicated, bad entries are skipped, and a string list is split', () => {
    const input = normalizeInput({ mode: 'profiles', usernames: ['@NASA', 'nasa', 'https://x.com/XDevelopers', 'bad handle!', ''] });
    assert.deepEqual(input.jobs[0].targets, ['NASA', 'XDevelopers']);
    assert.equal(input.invalid.length, 1);
    assert.deepEqual(jobsOf({ mode: 'user_posts', usernames: 'NASA, XDevelopers\nSpaceX' })[0].targets, ['NASA', 'XDevelopers', 'SpaceX']);
    assert.deepEqual(jobsOf({ mode: 'post', postUrls: ['https://x.com/a/status/123', '123', '456'] })[0].targets, ['123', '456']);
    assert.throws(() => normalizeInput({ mode: 'profiles', usernames: ['bad handle!'] }), /Skipped/);
});

test('search queries over 200 characters are refused with a clear reason, filters counted in', () => {
    const long = 'a'.repeat(201);
    const input = normalizeInput({ searchTerms: [long, 'from:NASA'] });
    assert.deepEqual(input.jobs[0].targets, ['from:NASA']);
    assert.match(input.invalid[0], /201 characters/);
    assert.throws(() => normalizeInput({ searchTerms: [long] }), /201 characters/);
    assert.throws(() => normalizeInput({ searchTerms: ['a'.repeat(195)], language: 'en' }), /with its filters/);
});

test('filter fields become search operators, and never double one in the query', () => {
    const [query] = queriesOf({
        searchTerms: ['artemis'],
        author: '@NASA',
        mentioning: 'SpaceX',
        language: 'EN',
        startDate: '2026-12-01',
        endDate: '2026-12-20T00:00:00.000Z',
        minLikes: 100,
        minReposts: '5',
        minReplies: 0,
        onlyImage: true,
        excludeReplies: true,
        excludeReposts: true,
    });
    assert.equal(query, 'artemis from:NASA @SpaceX lang:en since:2026-12-01 until:2026-12-20 min_faves:100 min_retweets:5 filter:images -filter:replies -filter:retweets');
    assert.deepEqual(queriesOf({ searchTerms: ['from:NASA lang:en', 'from:NASA'], language: 'en' }), ['from:NASA lang:en']);
    assert.deepEqual(queriesOf({ searchTerms: ['moon lang:ja'], language: 'en' }), ['moon lang:ja'], 'what is typed in the query wins');
    assert.deepEqual(queriesOf({ author: 'NASA', minLikes: 100 }), ['from:NASA min_faves:100'], 'filters alone are a search too');
    assert.deepEqual(queriesOf({ searchTerms: ['a'], language: 'any' }), ['a']);
});

test('bad filter values are refused with the field name', () => {
    assert.throws(() => normalizeInput({ searchTerms: ['a'], startDate: 'yesterday' }), /startDate/);
    assert.throws(() => normalizeInput({ searchTerms: ['a'], minLikes: -1 }), /minLikes/);
    assert.throws(() => normalizeInput({ searchTerms: ['a'], language: 'English language' }), /language/);
    assert.throws(() => normalizeInput({ searchTerms: ['a'], author: 'not a handle!' }), InputError);
});

test('links in startUrls are sorted into searches, posts and accounts', () => {
    const links = [
        { url: 'https://x.com/search?q=from%3ANASA%20artemis&src=typed_query&f=live' },
        'https://x.com/hashtag/Artemis',
        'https://twitter.com/NASA/status/1870000000000000001',
        { url: 'https://x.com/XDevelopers' },
        'https://example.com/',
        '',
    ];
    assert.deepEqual(sortStartUrls(links), {
        searches: ['from:NASA artemis', '#Artemis'],
        posts: ['https://twitter.com/NASA/status/1870000000000000001'],
        accounts: ['XDevelopers'],
        invalid: ['"https://example.com/" is not a link to a post, a profile or a search on X.'],
    });
    assert.deepEqual(jobsOf({ startUrls: links }), [
        { mode: 'search', targets: ['from:NASA artemis', '#Artemis'] },
        { mode: 'user_posts', targets: ['XDevelopers'] },
        { mode: 'post', targets: ['1870000000000000001'] },
    ]);
});

test('field names of other X actors work as they are', () => {
    assert.deepEqual(queriesOf({ twitterContent: 'make -"live laugh love"', queryType: 'Latest' }), ['make -"live laugh love"']);
    const other = normalizeInput({
        searchTerms: ['apify'],
        twitterHandles: ['NASA'],
        sort: 'Latest + Top',
        tweetLanguage: 'en',
        minimumFavorites: 5,
        minimumRetweets: 5,
        minimumReplies: 5,
        start: '2026-12-01',
        end: '2026-12-02',
        maxTweets: 60,
        includeSearchTerms: false,
        customMapFunction: '(object) => { return {...object} }',
    });
    assert.equal(other.sort, 'latest');
    assert.equal(other.maxItems, 60);
    assert.deepEqual(other.jobs, [
        { mode: 'search', targets: ['apify lang:en since:2026-12-01 until:2026-12-02 min_faves:5 min_retweets:5 min_replies:5'] },
        { mode: 'user_posts', targets: ['NASA'] },
    ]);
    assert.deepEqual(jobsOf({ tweetIDs: ['1870000000000000001'] }), [{ mode: 'post', targets: ['1870000000000000001'] }]);
});

test('query, username and ids are accepted as short forms', () => {
    assert.deepEqual(queriesOf({ mode: 'search', query: 'from:NASA' }), ['from:NASA']);
    assert.deepEqual(queriesOf({ mode: 'search', searchTerms: ['a'], query: 'b' }), ['a', 'b']);
    assert.deepEqual(jobsOf({ mode: 'followers', username: '@NASA' })[0].targets, ['NASA']);
    assert.deepEqual(jobsOf({ mode: 'profiles', usernames: ['XDevelopers'], ids: ['11348282'] })[0].targets, ['XDevelopers', '11348282']);
    assert.deepEqual(jobsOf({ mode: 'post', ids: ['1870000000000000001', 'https://x.com/a/status/1870000000000000002'] })[0].targets, ['1870000000000000001', '1870000000000000002']);
    assert.deepEqual(jobsOf({ mode: 'replies', ids: '1870000000000000001' })[0].targets, ['1870000000000000001']);
});

test('sort and mode are accepted in any case', () => {
    const input = normalizeInput({ searchTerms: ['a'], sort: 'Top', mode: 'SEARCH' });
    assert.equal(input.sort, 'top');
    assert.equal(input.jobs[0].mode, 'search');
});
