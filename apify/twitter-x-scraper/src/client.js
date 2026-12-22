/**
 * A small HTTP client for the data service behind this Actor (the Weir API).
 *
 * Retry policy, per request:
 * - 429 (rate limited): wait Retry-After (at most 60 s), up to 5 times, then give up.
 * - 429 that names a daily limit of the person running the Actor: not retried, waiting would not help.
 * - 5xx and network failures: retry four times with backoff (Retry-After when the API sends one).
 * - 401, 402, 403, 404 and other 4xx: never retried. A 402 (out of credits) cannot clear by
 *   retrying; only a person adding credits clears it.
 *
 * `fetch` and `sleep` are injectable so tests run without network and without waiting.
 */

export const DEFAULT_BASE_URL = 'https://api.weirapp.io';
export const VERSION = '1.0.0';
export const USER_AGENT = `weirapp-apify-actor/${VERSION} (+https://weirapp.io)`;

/** Error kinds the actor reacts to differently. */
export const ErrorKind = Object.freeze({
    AUTH: 'auth', // 401, 403: the key is wrong or lacks a scope. Stops the run.
    CREDITS: 'credits', // 402: out of credits. Stops the run.
    RATE_LIMIT: 'rate_limit', // 429 still returned after every allowed wait. Stops the run.
    DAILY_LIMIT: 'daily_limit', // 429 for today's runs of a free-plan user. Stops the run.
    UNAVAILABLE: 'unavailable', // 5xx or network failure after the retries. Skips the target.
    NOT_FOUND: 'not_found', // 404: no such account or post, or not public. Skips the target.
    BAD_REQUEST: 'bad_request', // 400 and other 4xx. Skips the target.
});

/** `details.reason` of a 429 that lasts until tomorrow (UTC). */
export const DAILY_LIMIT_REASON = 'end_user_daily_limit';

export class WeirError extends Error {
    constructor(message, { kind, status = null, code = null, details = null, requestId = null } = {}) {
        super(message);
        this.name = 'WeirError';
        this.kind = kind;
        this.status = status;
        this.code = code;
        this.details = details;
        this.requestId = requestId;
    }
}

const defaultSleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const silentLog = { info() {}, warning() {}, debug() {} };

/**
 * Seconds to wait before retrying, from the Retry-After header (seconds or an HTTP date), else
 * the error body's `details.retryAfterSeconds`, else `fallback`.
 */
export function retryAfterSeconds(headers, errorBody, fallback, now = Date.now()) {
    const header = headers?.get?.('retry-after');
    if (header) {
        const seconds = Number(header);
        if (Number.isFinite(seconds) && seconds >= 0) return seconds;
        const date = Date.parse(header);
        if (!Number.isNaN(date)) return Math.max(0, (date - now) / 1000);
    }
    const fromBody = errorBody?.details?.retryAfterSeconds;
    if (typeof fromBody === 'number' && Number.isFinite(fromBody) && fromBody >= 0) return fromBody;
    return fallback;
}

function kindForStatus(status) {
    if (status === 401 || status === 403) return ErrorKind.AUTH;
    if (status === 402) return ErrorKind.CREDITS;
    if (status === 404) return ErrorKind.NOT_FOUND;
    return ErrorKind.BAD_REQUEST;
}

function headerNumber(headers, name) {
    const raw = headers?.get?.(name);
    if (raw === null || raw === undefined || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
}

export class WeirClient {
    /**
     * @param {object} options
     * @param {string} options.apiKey Weir API key, sent as a bearer token. Never logged.
     * @param {Record<string, string>} [options.headers] Sent with every request.
     * @param {string} [options.baseUrl]
     * @param {typeof fetch} [options.fetch]
     * @param {(ms: number) => Promise<void>} [options.sleep]
     * @param {{info: Function, warning: Function, debug: Function}} [options.log]
     */
    constructor({
        apiKey,
        headers = {},
        baseUrl = DEFAULT_BASE_URL,
        fetch = globalThis.fetch,
        sleep = defaultSleep,
        log = silentLog,
        timeoutMs = 90_000,
        maxRateLimitRetries = 5,
        maxServerRetries = 4,
        maxWaitSeconds = 60,
        rateLimitFallbackSeconds = 10,
        serverBackoffSeconds = 2,
    }) {
        if (!apiKey) throw new Error('WeirClient needs an API key.');
        this.apiKey = apiKey;
        this.headers = headers;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.fetch = fetch;
        this.sleep = sleep;
        this.log = log;
        this.timeoutMs = timeoutMs;
        this.maxRateLimitRetries = maxRateLimitRetries;
        this.maxServerRetries = maxServerRetries;
        this.maxWaitSeconds = maxWaitSeconds;
        this.rateLimitFallbackSeconds = rateLimitFallbackSeconds;
        this.serverBackoffSeconds = serverBackoffSeconds;
        /** Running totals, read by the actor for its summary. */
        this.stats = {
            requests: 0,
            creditsCharged: 0,
            creditsRemaining: null,
            rateLimitWaits: 0,
            serverRetries: 0,
        };
    }

    /** Builds the full URL; `query` values that are null, undefined or '' are left out. */
    buildUrl(path, query) {
        const url = new URL(this.baseUrl + path);
        for (const [name, value] of Object.entries(query ?? {})) {
            if (value !== undefined && value !== null && value !== '') url.searchParams.set(name, String(value));
        }
        return url.toString();
    }

    /**
     * Sends one request, retrying as described at the top of this file.
     * Resolves to `{ data, meta, status }` on 2xx; throws a WeirError otherwise.
     */
    async request({ method = 'GET', path, query, body }) {
        const url = this.buildUrl(path, query);
        const headers = {
            ...this.headers,
            authorization: `Bearer ${this.apiKey}`,
            accept: 'application/json',
            'user-agent': USER_AGENT,
        };
        if (body !== undefined) headers['content-type'] = 'application/json';
        const payload = body !== undefined ? JSON.stringify(body) : undefined;

        let rateLimitRetries = 0;
        let serverRetries = 0;

        for (;;) {
            let response;
            let text;
            try {
                response = await this.fetch(url, {
                    method,
                    headers,
                    body: payload,
                    signal: AbortSignal.timeout(this.timeoutMs),
                });
                // Read the body here too: a connection reset or timeout mid-body is a network
                // failure and is retried like one.
                text = await response.text();
            } catch (error) {
                const reason = error?.name === 'TimeoutError' ? `no answer within ${Math.round(this.timeoutMs / 1000)} s` : (error?.message ?? String(error));
                if (serverRetries < this.maxServerRetries) {
                    serverRetries += 1;
                    this.stats.serverRetries += 1;
                    const wait = Math.min(this.maxWaitSeconds, this.serverBackoffSeconds * 2 ** (serverRetries - 1));
                    this.log.warning(`The data service did not answer (${reason}); retry ${serverRetries}/${this.maxServerRetries} in ${wait} s.`);
                    await this.sleep(wait * 1000);
                    continue;
                }
                throw new WeirError(`The data service did not answer: ${reason}.`, { kind: ErrorKind.UNAVAILABLE });
            }

            this.stats.requests += 1;
            const charged = headerNumber(response.headers, 'x-credits-charged');
            if (charged !== null) this.stats.creditsCharged += charged;
            const remaining = headerNumber(response.headers, 'x-credits-remaining');
            if (remaining !== null) this.stats.creditsRemaining = remaining;

            let json = null;
            try {
                json = text ? JSON.parse(text) : null;
            } catch {
                json = null;
            }

            if (response.ok) {
                return { data: json?.data, meta: json?.meta ?? {}, status: response.status };
            }

            const errorBody = json?.error ?? null;
            const status = response.status;
            const apiMessage = errorBody?.message ?? `HTTP ${status}`;
            const requestId = json?.meta?.requestId ?? response.headers?.get?.('x-request-id') ?? null;

            if (status === 429) {
                if (errorBody?.details?.reason === DAILY_LIMIT_REASON) {
                    throw new WeirError(apiMessage, { kind: ErrorKind.DAILY_LIMIT, status, code: errorBody.code ?? null, details: errorBody.details, requestId });
                }
                if (rateLimitRetries >= this.maxRateLimitRetries) {
                    throw new WeirError(apiMessage, { kind: ErrorKind.RATE_LIMIT, status, code: errorBody?.code ?? null, details: errorBody?.details ?? null, requestId });
                }
                rateLimitRetries += 1;
                this.stats.rateLimitWaits += 1;
                const wait = Math.min(this.maxWaitSeconds, Math.max(1, retryAfterSeconds(response.headers, errorBody, this.rateLimitFallbackSeconds)));
                this.log.info(`Busy; waiting ${Math.ceil(wait)} s (wait ${rateLimitRetries}/${this.maxRateLimitRetries}).`);
                await this.sleep(Math.ceil(wait * 1000));
                continue;
            }

            if (status >= 500) {
                if (serverRetries >= this.maxServerRetries) {
                    throw new WeirError(apiMessage, { kind: ErrorKind.UNAVAILABLE, status, code: errorBody?.code ?? null, details: errorBody?.details ?? null, requestId });
                }
                serverRetries += 1;
                this.stats.serverRetries += 1;
                const backoff = this.serverBackoffSeconds * 2 ** (serverRetries - 1);
                const wait = Math.min(this.maxWaitSeconds, Math.max(1, retryAfterSeconds(response.headers, errorBody, backoff)));
                this.log.warning(`X is busy (${status}); retry ${serverRetries}/${this.maxServerRetries} in ${Math.ceil(wait)} s.`);
                await this.sleep(Math.ceil(wait * 1000));
                continue;
            }

            throw new WeirError(apiMessage, {
                kind: kindForStatus(status),
                status,
                code: errorBody?.code ?? null,
                details: errorBody?.details ?? null,
                requestId,
            });
        }
    }
}
