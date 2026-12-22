/** What a person reads when a run ends, and the SUMMARY record. */

import { ErrorKind, WeirError } from './client.js';
import { FREE_PLAN_MAX_RESULTS, FREE_PLAN_RUNS_PER_DAY, InputError, MAX_RESULTS_PER_RUN } from './input.js';

const REPORT = 'Please open an issue in the Issues tab with the run id, and we will look at it.';

/** The message shown when the run stops on an error. */
export function failureMessage(error) {
    if (error instanceof InputError) return error.message;
    if (!(error instanceof WeirError)) return `Unexpected error: ${error?.message ?? error}. ${REPORT}`;
    switch (error.kind) {
        case ErrorKind.AUTH:
        case ErrorKind.CREDITS:
            return `This Actor cannot reach its data service right now. The problem is on our side, not in your input. ${REPORT}`;
        case ErrorKind.DAILY_LIMIT:
            if (error.details?.scope === 'everyone') {
                return "The free runs of this Actor are used up for today. They come back at 00:00 UTC. Runs on any paid Apify plan are not affected.";
            }
            return `Apify's free plan includes ${FREE_PLAN_RUNS_PER_DAY} runs a day of this Actor, and today's are used up. They come back at 00:00 UTC. On any paid Apify plan there is no daily limit.`;
        case ErrorKind.RATE_LIMIT:
            return 'The data service stayed busy after several waits. Nothing is charged for results that were not saved. Please run it again in a few minutes.';
        case ErrorKind.UNAVAILABLE:
            return 'X did not answer in time, after several tries. Nothing is charged for results that were not saved. Please run it again in a few minutes.';
        case ErrorKind.NOT_FOUND:
            return 'Nothing found: the account or post does not exist, is suspended, protected or not public.';
        default:
            return `The request was refused: ${error.message}`;
    }
}

/** The SUMMARY record in the run's key-value store. */
export function summaryRecord(summary, sink) {
    return {
        results: summary?.results ?? 0,
        stopReason: summary?.stopReason ?? null,
        skippedTargets: summary?.skipped ?? 0,
        notFound: summary?.notFound ?? [],
        targets: (summary?.targets ?? []).map((target) => ({
            mode: target.mode ?? null,
            target: target.target,
            results: target.results,
            reason: target.reason,
            ...(target.error && [ErrorKind.NOT_FOUND, ErrorKind.BAD_REQUEST].includes(target.reason) ? { error: target.error } : {}),
        })),
        savedResults: sink?.saved ?? 0,
    };
}

/** Why a successful run stopped early, if it did. */
export function endNote(summary, { freePlan = false, maxItems = null } = {}) {
    switch (summary?.stopReason) {
        case 'charge_limit':
            return ' Stopped at the maximum charge set for this run.';
        case 'max_results':
            if (freePlan && (maxItems === null || maxItems > FREE_PLAN_MAX_RESULTS)) {
                return ` Runs on Apify's free plan return the first ${FREE_PLAN_MAX_RESULTS} results. On any paid Apify plan, one run returns up to ${MAX_RESULTS_PER_RUN.toLocaleString('en-US')}.`;
            }
            return maxItems !== null && maxItems < MAX_RESULTS_PER_RUN ? '' : ` Stopped at ${MAX_RESULTS_PER_RUN.toLocaleString('en-US')} results, the most one run returns.`;
        default:
            return '';
    }
}
