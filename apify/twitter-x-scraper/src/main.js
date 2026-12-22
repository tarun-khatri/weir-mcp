/**
 * Twitter (X) Scraper: public posts, profiles, followers and replies into an Apify dataset.
 * Billed per saved result through Apify. The person who runs it needs no X account and no key.
 */

import { createHash } from 'node:crypto';

import { Actor, log } from 'apify';

import { WeirClient } from './client.js';
import { FREE_PLAN_MAX_RESULTS, InputError, MAX_RESULTS_PER_RUN, normalizeInput } from './input.js';
import { endNote, failureMessage, summaryRecord } from './messages.js';
import { MAX_UNAVAILABLE_IN_A_ROW, runJobs } from './modes.js';
import { createSink } from './sink.js';

/** Set to 1 only for our own test runs, which are not billed per result. */
const ALLOW_UNBILLED = process.env.ALLOW_UNBILLED_RUNS === '1';

/**
 * Tells the data service which runs belong to the same person, so that free-plan runs can be
 * shared out fairly. Only a one-way code made from the Apify user id is sent, never the id itself.
 */
function runHeaders(freePlan) {
    const userId = process.env.APIFY_USER_ID;
    return {
        'x-end-user': userId ? createHash('sha256').update(`twitter-x-scraper:${userId}`).digest('hex').slice(0, 32) : 'local',
        'x-end-plan': freePlan ? 'free' : 'paid',
        ...(process.env.ACTOR_RUN_ID ? { 'x-end-run': process.env.ACTOR_RUN_ID } : {}),
    };
}

await Actor.init();

let sink = null;
let summary = null;

try {
    const input = normalizeInput((await Actor.getInput()) ?? {});
    for (const note of input.notes) log.warning(note);
    for (const problem of input.invalid) log.warning(`Skipped: ${problem}`);

    const freePlan = Actor.isAtHome() && process.env.APIFY_USER_IS_PAYING !== '1';
    const cap = Math.min(input.maxItems, MAX_RESULTS_PER_RUN, freePlan ? FREE_PLAN_MAX_RESULTS : Infinity);
    if (freePlan && input.maxItems > FREE_PLAN_MAX_RESULTS) {
        log.warning(`Apify's free plan: this run returns the first ${FREE_PLAN_MAX_RESULTS} results. On any paid Apify plan it returns up to ${MAX_RESULTS_PER_RUN.toLocaleString('en-US')}.`);
    }

    sink = createSink(Actor, { log, maxResults: cap });
    const apiKey = String(process.env.WEIR_SERVICE_KEY ?? '').trim();
    if (!apiKey || (Actor.isAtHome() && !sink.billable && !ALLOW_UNBILLED)) {
        throw new InputError('This Actor is being set up and cannot run yet. Nothing was charged. Please try again later.');
    }

    for (const job of input.jobs) log.info(`${job.mode}: ${job.targets.length} to do.`);
    log.info(`Up to ${cap} result(s) in this run.`);

    const client = new WeirClient({ apiKey, log, headers: runHeaders(freePlan) });
    let lastStatusAt = 0;
    const onProgress = (current) => {
        const now = Date.now();
        if (now - lastStatusAt < 10_000) return;
        lastStatusAt = now;
        Actor.setStatusMessage(`${current.results} result(s) so far`).catch(() => {});
    };

    summary = await runJobs({ client, input, sink, log, onProgress });
    await Actor.setValue('SUMMARY', summaryRecord(summary, sink));

    const skipped = summary.skipped ? ` ${summary.skipped} input(s) skipped, see the log.` : '';
    const missing = summary.notFound.length ? ` ${summary.notFound.length} id(s) not found.` : '';
    if (summary.results === 0 && summary.skipped > 0 && summary.skipped === summary.targets.length) {
        const failed = summary.targets.find((target) => target.error);
        await Actor.fail(`No results: every input failed. First reason: ${failed?.error ?? 'unknown'}`);
    } else {
        const message = `Done: ${summary.results} result(s).${endNote(summary, { freePlan, maxItems: input.maxItems })}${skipped}${missing}`;
        log.info(message);
        await Actor.exit(message);
    }
} catch (error) {
    const partial = error?.summary ?? summary;
    if (partial) {
        try {
            await Actor.setValue('SUMMARY', summaryRecord(partial, sink));
        } catch {
            // The failure message below matters more than the summary record.
        }
    }
    const saved = partial?.results ? ` ${partial.results} result(s) collected before this are saved in the dataset.` : '';
    const stopped = error?.stoppedRun ? ` Stopped after ${MAX_UNAVAILABLE_IN_A_ROW} inputs in a row failed.` : '';
    const message = `${failureMessage(error)}${stopped}${saved}`;
    log.error(message);
    await Actor.fail(message);
}
