import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { ErrorKind, WeirError } from '../src/client.js';
import { FREE_PLAN_MAX_RESULTS, FREE_PLAN_RUNS_PER_DAY, InputError, MAX_RESULTS_PER_RUN } from '../src/input.js';
import { endNote, failureMessage, summaryRecord } from '../src/messages.js';

const weirError = (kind, details) => new WeirError('raw text of the service', { kind, details });
const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('problems on our side are named as such and never blame the input', () => {
    for (const kind of [ErrorKind.AUTH, ErrorKind.CREDITS]) {
        const message = failureMessage(weirError(kind));
        assert.match(message, /on our side/);
        assert.match(message, /Issues tab/);
        assert.doesNotMatch(message, /raw text/);
    }
    assert.match(failureMessage(weirError(ErrorKind.UNAVAILABLE)), /run it again/);
    assert.match(failureMessage(weirError(ErrorKind.RATE_LIMIT)), /run it again/);
    assert.match(failureMessage(weirError(ErrorKind.DAILY_LIMIT)), new RegExp(`${FREE_PLAN_RUNS_PER_DAY} runs a day`));
    assert.match(failureMessage(weirError(ErrorKind.DAILY_LIMIT, { scope: 'everyone' })), /used up for today/);
    assert.match(failureMessage(weirError(ErrorKind.BAD_REQUEST)), /raw text/);
    assert.equal(failureMessage(new InputError('Fill in a query.')), 'Fill in a query.');
    assert.match(failureMessage(new TypeError('x is undefined')), /Unexpected error: x is undefined/);
});

test('the end note explains a short result', () => {
    assert.equal(endNote({ stopReason: null }), '');
    assert.match(endNote({ stopReason: 'charge_limit' }), /maximum charge/);
    assert.match(endNote({ stopReason: 'max_results' }, { freePlan: true, maxItems: 500 }), new RegExp(`first ${FREE_PLAN_MAX_RESULTS} results`));
    assert.equal(endNote({ stopReason: 'max_results' }, { freePlan: true, maxItems: 20 }), '');
    assert.equal(endNote({ stopReason: 'max_results' }, { freePlan: false, maxItems: 300 }), '');
    assert.match(endNote({ stopReason: 'max_results' }, { freePlan: false, maxItems: MAX_RESULTS_PER_RUN }), /10,000/);
});

test('the summary record lists each input and leaves internal errors out', () => {
    const summary = {
        results: 3,
        stopReason: null,
        skipped: 2,
        notFound: ['999'],
        targets: [
            { mode: 'search', target: 'from:NASA', results: 3, reason: 'end' },
            { mode: 'user_posts', target: 'gone', results: 0, reason: 'not_found', error: 'suspended' },
            { mode: 'user_posts', target: 'busy', results: 0, reason: 'unavailable', error: 'internal detail' },
        ],
    };
    const record = summaryRecord(summary, { saved: 3 });
    assert.equal(record.savedResults, 3);
    assert.equal(record.targets[1].error, 'suspended');
    assert.equal(record.targets[2].error, undefined);
    assert.deepEqual(summaryRecord(null, null), { results: 0, stopReason: null, skippedTargets: 0, notFound: [], targets: [], savedResults: 0 });
});

test('nothing a user reads on Apify links to or advertises another product', () => {
    const definitions = readdirSync(new URL('../.actor/', import.meta.url)).map((name) => `.actor/${name}`);
    for (const path of ['README.md', ...definitions]) assert.doesNotMatch(file(path), /weir|sign ?up/i, path);
    for (const path of ['src/messages.js', 'src/input.js', 'src/modes.js', 'src/main.js']) {
        assert.doesNotMatch(file(path), /weirapp\.io|sign ?up/i, path);
    }
    // Links in the README lead only to X, to X's media servers, or to the example post's own link.
    const links = [...file('README.md').matchAll(/https?:\/\/([^/\s"')`]+)/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(links)].filter((host) => !['x.com', 'pbs.twimg.com', 'video.twimg.com', 't.co', 'youtu.be'].includes(host)), []);
});

test('the numbers in the README and the form are the ones in the code', () => {
    const readme = file('README.md');
    const form = JSON.parse(file('.actor/input_schema.json'));
    assert.match(readme, new RegExp(`${FREE_PLAN_MAX_RESULTS} results`));
    assert.match(readme, new RegExp(`${FREE_PLAN_RUNS_PER_DAY} runs a day`));
    assert.match(readme, /10,000 results/);
    assert.match(form.description, new RegExp(`up to ${FREE_PLAN_MAX_RESULTS} results`));
    assert.equal(form.properties.maxItems.maximum, MAX_RESULTS_PER_RUN);
    assert.ok(form.properties.maxItems.prefill <= FREE_PLAN_MAX_RESULTS);
});
