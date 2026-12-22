/**
 * Reads and checks the actor input and turns it into jobs.
 * Pure functions: no Apify SDK, no network.
 *
 * With `mode` set, one job runs. With `mode` "auto" (or left out), every filled field runs:
 * search queries, then usernames (their posts), then post links.
 *
 * Field names that other X actors use are read too, so an existing input usually works as it is.
 */

export const MODES = Object.freeze(['search', 'user_posts', 'profiles', 'followers', 'following', 'replies', 'post']);
export const DEFAULT_MAX_ITEMS = 100;
/** No run returns more than this many results, whatever the input says. */
export const MAX_RESULTS_PER_RUN = 10_000;
/** Runs started on Apify's free plan return at most this many results. Said in the README and the input form. */
export const FREE_PLAN_MAX_RESULTS = 20;
/** Runs a day on Apify's free plan. Counted by the data service; said in the README. */
export const FREE_PLAN_RUNS_PER_DAY = 10;
export const MAX_QUERY_LENGTH = 200;

export class InputError extends Error {
    constructor(message) {
        super(message);
        this.name = 'InputError';
    }
}

const USERNAME = /^[A-Za-z0-9_]{1,50}$/;
const POST_ID = /^\d{1,19}$/;
const PROFILE_LINK = /^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#\s]+)/i;
const DATE = /^\d{4}-\d{2}-\d{2}/;
/** First path segments on x.com that are pages, not accounts. */
const NOT_ACCOUNTS = new Set(['i', 'home', 'search', 'explore', 'notifications', 'messages', 'settings', 'intent', 'share', 'hashtag', 'compose']);

/** A username (without @) or numeric account id from "@NASA", "NASA", "11348282" or "https://x.com/NASA". */
export function parseUsername(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    const link = PROFILE_LINK.exec(raw);
    const candidate = (link ? link[1] : raw).replace(/^@/, '');
    if (!USERNAME.test(candidate) || (link && NOT_ACCOUNTS.has(candidate.toLowerCase()))) {
        throw new InputError(`"${raw}" is not an X username, numeric user id or profile link.`);
    }
    return candidate;
}

/** A numeric post id from a post URL (x.com or twitter.com, any /status/ form) or a bare id. */
export function parsePostId(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    const link = /\/status(?:es)?\/(\d+)/.exec(raw);
    const id = link ? link[1] : raw;
    if (!POST_ID.test(id)) throw new InputError(`"${raw}" is not an X post URL or numeric post id.`);
    return id;
}

export function isNumericId(value) {
    return /^\d{1,19}$/.test(value);
}

/** Accepts an array, or one string (split on new lines and commas when `split` is true). */
function asList(value, { split }) {
    if (value === undefined || value === null || value === '') return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return split ? value.split(/[\n,]+/) : [value];
    return [value];
}

/** Parses each entry; bad entries are collected instead of failing the whole run. */
function parseEach(values, parser, { caseInsensitive = false } = {}) {
    const valid = [];
    const invalid = [];
    const seen = new Set();
    for (const value of values) {
        try {
            const parsed = parser(value);
            if (parsed === null) continue;
            const key = caseInsensitive ? parsed.toLowerCase() : parsed;
            if (seen.has(key)) continue;
            seen.add(key);
            valid.push(parsed);
        } catch (error) {
            if (error instanceof InputError) invalid.push(error.message);
            else throw error;
        }
    }
    return { valid, invalid };
}

function parseSearchTerm(value) {
    const term = String(value ?? '').trim();
    if (!term) return null;
    if (term.length > MAX_QUERY_LENGTH) {
        throw new InputError(`Search query "${term.slice(0, 40)}..." is ${term.length} characters with its filters; the most is ${MAX_QUERY_LENGTH}.`);
    }
    return term;
}

function parseCount(value, field, fallback) {
    if (value === undefined || value === null || value === '') return { count: fallback, note: null };
    const number = Number(value);
    if (!Number.isFinite(number) || number < 1) throw new InputError(`"${field}" must be a whole number from 1 to ${MAX_RESULTS_PER_RUN}.`);
    const whole = Math.floor(number);
    if (whole > MAX_RESULTS_PER_RUN) return { count: MAX_RESULTS_PER_RUN, note: `"${field}" ${whole} is above the limit; using ${MAX_RESULTS_PER_RUN}.` };
    return { count: whole, note: null };
}

function pick(value, allowed, fallback, field) {
    if (value === undefined || value === null || value === '') return fallback;
    const normalized = String(value).trim().toLowerCase();
    if (!allowed.includes(normalized)) throw new InputError(`"${field}" must be one of: ${allowed.join(', ')}.`);
    return normalized;
}

/** "Latest", "Top", and the "Latest + Top" some actors offer (read as latest). */
function parseSort(input) {
    const value = input.sort ?? input.queryType;
    if (typeof value === 'string' && /latest/i.test(value)) return 'latest';
    return pick(value, ['latest', 'top'], 'latest', 'sort');
}

const first = (...values) => values.find((value) => value !== undefined && value !== null && value !== '');

/**
 * X search operators from filter fields. A filter that the query already carries is not added
 * twice, so `from:NASA lang:en` with language "en" stays as it is.
 */
export function searchFilters(input) {
    const filters = [];
    const add = (operator, value) => {
        if (value === undefined || value === null || value === '' || value === false) return;
        filters.push({ operator, text: `${operator}${value === true ? '' : value}` });
    };
    const name = (value) => {
        const parsed = first(value);
        return parsed === undefined ? undefined : parseUsername(parsed);
    };
    const date = (value, field) => {
        const raw = first(value);
        if (raw === undefined) return undefined;
        const text = String(raw).trim();
        if (!DATE.test(text)) throw new InputError(`"${field}" must be a date like 2026-12-01.`);
        return text.slice(0, 10);
    };
    const count = (value, field) => {
        const raw = first(value);
        if (raw === undefined) return undefined;
        const number = Number(raw);
        if (!Number.isInteger(number) || number < 0) throw new InputError(`"${field}" must be a whole number.`);
        return number === 0 ? undefined : number;
    };
    add('from:', name(first(input.author, input.from)));
    add('to:', name(first(input.inReplyTo, input.to)));
    add('@', name(first(input.mentioning)));
    const language = first(input.language, input.tweetLanguage, input.lang);
    if (language !== undefined && language !== 'any') {
        if (!/^[A-Za-z-]{2,7}$/.test(String(language))) throw new InputError('"language" must be a code such as en, es or ja.');
        add('lang:', String(language).toLowerCase());
    }
    add('since:', date(first(input.startDate, input.start, input.since), 'startDate'));
    add('until:', date(first(input.endDate, input.end, input.until), 'endDate'));
    add('min_faves:', count(first(input.minLikes, input.minimumFavorites, input.min_faves), 'minLikes'));
    add('min_retweets:', count(first(input.minReposts, input.minimumRetweets, input.min_retweets), 'minReposts'));
    add('min_replies:', count(first(input.minReplies, input.minimumReplies, input.min_replies), 'minReplies'));
    if (input.onlyImage === true) add('filter:images', true);
    if (input.onlyVideo === true) add('filter:videos', true);
    if (input.onlyQuote === true) add('filter:quote', true);
    if (input.excludeReplies === true) add('-filter:replies', true);
    if (input.excludeReposts === true) add('-filter:retweets', true);
    return filters;
}

function withFilters(term, filters) {
    const lower = ` ${term.toLowerCase()}`;
    const extra = filters.filter(({ operator }) => !lower.includes(` ${operator.toLowerCase()}`)).map(({ text }) => text);
    return [term, ...extra].filter(Boolean).join(' ');
}

/** Sorts links from a "start URLs" field into searches, posts and accounts. */
export function sortStartUrls(value) {
    const out = { searches: [], posts: [], accounts: [], invalid: [] };
    for (const entry of asList(value, { split: true })) {
        const url = String(entry && typeof entry === 'object' ? (entry.url ?? '') : (entry ?? '')).trim();
        if (!url) continue;
        if (/\/status(?:es)?\/\d+/.test(url)) {
            out.posts.push(url);
        } else if (/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/search\?/i.test(url)) {
            const query = new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('q');
            if (query) out.searches.push(query);
            else out.invalid.push(`"${url}" is a search link without a query.`);
        } else if (/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/hashtag\/([^/?#]+)/i.test(url)) {
            out.searches.push(`#${decodeURIComponent(/\/hashtag\/([^/?#]+)/i.exec(url)[1])}`);
        } else {
            try {
                const account = parseUsername(url);
                if (account) out.accounts.push(account);
            } catch {
                out.invalid.push(`"${url}" is not a link to a post, a profile or a search on X.`);
            }
        }
    }
    return out;
}

const MISSING = {
    search: 'Search posts needs at least one query in "Search queries" (searchTerms), for example "from:NASA artemis".',
    user_posts: 'Posts from usernames needs at least one entry in "Usernames" (usernames), for example "NASA".',
    profiles: 'Profiles needs at least one entry in "Usernames" (usernames), for example "NASA".',
    followers: 'Followers needs at least one entry in "Usernames" (usernames), for example "NASA".',
    following: 'Following needs at least one entry in "Usernames" (usernames), for example "NASA".',
    replies: 'Replies to posts needs at least one entry in "Post links or ids" (postUrls).',
    post: 'Posts by link needs at least one entry in "Post links or ids" (postUrls).',
};

/**
 * Checks the input and returns
 * `{ jobs: [{ mode, targets }], invalid, maxItems, maxItemsPerTarget, sort, repliesSort, notes }`.
 * Throws InputError when nothing usable is left.
 */
export function normalizeInput(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const asked = String(first(input.mode) ?? 'auto').trim().toLowerCase();
    if (asked !== 'auto' && !MODES.includes(asked)) throw new InputError(`Unknown mode "${input.mode}". Use one of: auto, ${MODES.join(', ')}.`);

    const total = parseCount(first(input.maxItems, input.maxTweets, input.resultsLimit), 'maxItems', DEFAULT_MAX_ITEMS);
    const each = parseCount(first(input.maxItemsPerTarget), 'maxItemsPerTarget', null);
    const sort = parseSort(input);
    const repliesSort = pick(input.repliesSort, ['latest', 'relevance', 'likes'], 'latest', 'repliesSort');
    const links = sortStartUrls(input.startUrls);
    const filters = searchFilters(input);

    const searchValues = [
        ...asList(input.searchTerms, { split: false }),
        ...asList(input.query, { split: false }),
        ...asList(input.twitterContent, { split: false }),
        ...links.searches,
    ].filter((value) => String(value ?? '').trim() !== '');
    // Filters alone are a search too: author "NASA" and minLikes 100 need no other words.
    if (searchValues.length === 0 && filters.length > 0) searchValues.push('');
    const searches = parseEach(searchValues.map((value) => withFilters(String(value).trim(), filters)), parseSearchTerm);
    const accounts = parseEach(
        [
            ...asList(input.usernames, { split: true }),
            ...asList(input.username, { split: true }),
            ...asList(input.twitterHandles, { split: true }),
            ...links.accounts,
            // A bare `ids` list is read as account ids in the account modes only.
            ...(['user_posts', 'profiles', 'followers', 'following'].includes(asked) ? asList(input.ids, { split: true }) : []),
        ],
        parseUsername,
        { caseInsensitive: true },
    );
    const posts = parseEach(
        [
            ...asList(input.postUrls, { split: true }),
            ...asList(input.tweetIDs ?? input.tweetIds, { split: true }),
            ...links.posts,
            ...(['replies', 'post'].includes(asked) ? asList(input.ids, { split: true }) : []),
        ],
        parsePostId,
    );

    const fieldFor = { search: searches, replies: posts, post: posts };
    let jobs;
    let invalid;
    if (asked === 'auto') {
        jobs = [
            { mode: 'search', targets: searches.valid },
            { mode: 'user_posts', targets: accounts.valid },
            { mode: 'post', targets: posts.valid },
        ].filter((job) => job.targets.length > 0);
        invalid = [...searches.invalid, ...accounts.invalid, ...posts.invalid, ...links.invalid];
    } else {
        const parsed = fieldFor[asked] ?? accounts;
        jobs = parsed.valid.length > 0 ? [{ mode: asked, targets: parsed.valid }] : [];
        invalid = [...parsed.invalid, ...links.invalid];
    }

    if (jobs.length === 0) {
        const reasons = invalid.length ? ` Skipped: ${invalid.slice(0, 3).join(' ')}` : '';
        const need = asked === 'auto' ? 'Fill in at least one of "Search queries", "Usernames" or "Post links or ids".' : MISSING[asked];
        throw new InputError(`${need}${reasons}`);
    }

    return {
        jobs,
        invalid,
        maxItems: total.count,
        maxItemsPerTarget: each.count,
        sort,
        repliesSort,
        notes: [total.note, each.note].filter(Boolean),
    };
}
