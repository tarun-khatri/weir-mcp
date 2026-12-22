/**
 * Where results go, and how they are billed.
 *
 * Billing is per saved result, through Apify:
 * - Apify's own event `apify-default-dataset-item` charges for each row by itself when it is saved, or
 * - a custom event `result`, if the Actor's pricing has one, is charged here for exactly the rows saved.
 *
 * Rows are saved only as far as the maximum charge the user set for the run still covers.
 * The Apify `Actor` is passed in so tests can use a fake.
 */

export const DATASET_ITEM_EVENT = 'apify-default-dataset-item';
export const CUSTOM_EVENT = 'result';

/**
 * The highest price among the discount tiers of an event, or null.
 * A tiered event has no flat price in the pricing record, and the SDK reads only flat prices, so
 * without this the user's maximum charge would not be respected for tiered pricing.
 */
export function highestTierPrice(pricingInfoJson, eventName) {
    try {
        const event = JSON.parse(pricingInfoJson ?? '')?.pricingPerEvent?.actorChargeEvents?.[eventName];
        const prices = Object.values(event?.eventTieredPricingUsd ?? {})
            .map((tier) => Number(tier?.tieredEventPriceUsd ?? tier))
            .filter((price) => Number.isFinite(price) && price > 0);
        return prices.length > 0 ? Math.max(...prices) : null;
    } catch {
        return null;
    }
}

export function createSink(actor, { log, maxResults = Infinity, env = process.env } = {}) {
    let chargingManager = null;
    let eventName = null;
    let tierPrice = null;
    let maxTotalChargeUsd = Infinity;
    try {
        chargingManager = actor.getChargingManager?.() ?? null;
        const pricing = chargingManager?.getPricingInfo();
        if (pricing?.isPayPerEvent) {
            const events = Object.keys(pricing.perEventPrices ?? {});
            if (events.includes(CUSTOM_EVENT)) eventName = CUSTOM_EVENT;
            else if (events.includes(DATASET_ITEM_EVENT)) eventName = DATASET_ITEM_EVENT;
            if (eventName && !(Number(pricing.perEventPrices[eventName]) > 0)) {
                tierPrice = highestTierPrice(env.APIFY_ACTOR_PRICING_INFO, eventName);
            }
            if (Number(pricing.maxTotalChargeUsd) > 0) maxTotalChargeUsd = Number(pricing.maxTotalChargeUsd);
        }
    } catch (error) {
        log?.debug?.(`Pricing info unavailable: ${error?.message ?? error}`);
    }

    return {
        /** True when each saved result is billed to the person who runs the Actor. */
        billable: eventName !== null,
        eventName,
        saved: 0,
        maxResults,
        /** How many more rows can be saved: the run's own limit, and what the maximum charge still covers. */
        capacity() {
            const own = Math.max(0, this.maxResults - this.saved);
            if (!eventName) return own;
            if (tierPrice !== null) {
                if (maxTotalChargeUsd === Infinity) return own;
                const left = Math.floor(Number((maxTotalChargeUsd / tierPrice - this.saved).toFixed(4)));
                return Math.min(own, Math.max(0, left));
            }
            try {
                const left = chargingManager.calculateMaxEventChargeCountWithinLimit(eventName);
                return typeof left === 'number' && !Number.isNaN(left) ? Math.min(own, Math.max(0, Math.floor(left))) : own;
            } catch {
                return own;
            }
        },
        /** Which limit ends the run when `capacity()` is 0. */
        limitReason() {
            return this.saved >= this.maxResults ? 'max_results' : 'charge_limit';
        },
        async push(rows) {
            const room = this.capacity();
            const batch = rows.length <= room ? rows : rows.slice(0, room);
            if (batch.length === 0) return { accepted: 0, stop: true, reason: this.limitReason() };
            await actor.pushData(batch);
            this.saved += batch.length;
            let limitReached = false;
            if (eventName === CUSTOM_EVENT) {
                const result = await actor.charge({ eventName, count: batch.length });
                limitReached = Boolean(result?.eventChargeLimitReached);
            }
            const stop = limitReached || batch.length < rows.length || this.capacity() <= 0;
            return { accepted: batch.length, stop, ...(stop ? { reason: limitReached ? 'charge_limit' : this.limitReason() } : {}) };
        },
    };
}
