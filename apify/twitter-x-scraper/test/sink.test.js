import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSink, CUSTOM_EVENT, DATASET_ITEM_EVENT, highestTierPrice } from '../src/sink.js';
import { quietLog } from './helpers.js';

const rows = (count) => Array.from({ length: count }, (_, i) => ({ id: String(i) }));

/** Counts like Apify's SDK: a budget in dollars, a price for each event. */
function fakeActor({ prices, budget = Infinity, isPayPerEvent = true } = {}) {
    const state = { pushed: [], charged: {} };
    const total = () => Object.entries(state.charged).reduce((sum, [name, count]) => sum + count * (prices?.[name] ?? 0), 0);
    const left = (name) => (prices?.[name] ? Math.max(0, Math.floor(Number(((budget - total()) / prices[name]).toFixed(4)))) : Infinity);
    const count = (name, n) => { state.charged[name] = (state.charged[name] ?? 0) + n; };
    return {
        state,
        actor: {
            getChargingManager: () => ({
                getPricingInfo: () => ({ isPayPerEvent, perEventPrices: prices ?? {}, maxTotalChargeUsd: budget }),
                calculateMaxEventChargeCountWithinLimit: left,
            }),
            async pushData(batch) {
                state.pushed.push(...batch);
                if (prices && DATASET_ITEM_EVENT in prices) count(DATASET_ITEM_EVENT, batch.length);
            },
            async charge({ eventName, count: n }) {
                count(eventName, n);
                return { eventChargeLimitReached: left(eventName) <= 0, chargedCount: n };
            },
        },
    };
}

test("Apify's own event bills each saved row; nothing is charged by hand", async () => {
    const { actor, state } = fakeActor({ prices: { 'apify-actor-start': 0.00005, [DATASET_ITEM_EVENT]: 0.00025 } });
    const sink = createSink(actor, { log: quietLog });
    assert.equal(sink.billable, true);
    assert.equal(sink.eventName, DATASET_ITEM_EVENT);
    assert.deepEqual(await sink.push(rows(20)), { accepted: 20, stop: false });
    assert.equal(state.pushed.length, 20);
    assert.deepEqual(state.charged, { [DATASET_ITEM_EVENT]: 20 });
});

test('rows stop at the maximum charge of the run', async () => {
    const { actor, state } = fakeActor({ prices: { [DATASET_ITEM_EVENT]: 0.00025 }, budget: 0.01 });
    const sink = createSink(actor, { log: quietLog });
    assert.equal(sink.capacity(), 40);
    assert.deepEqual(await sink.push(rows(30)), { accepted: 30, stop: false });
    assert.deepEqual(await sink.push(rows(30)), { accepted: 10, stop: true, reason: 'charge_limit' });
    assert.deepEqual(await sink.push(rows(5)), { accepted: 0, stop: true, reason: 'charge_limit' });
    assert.equal(state.pushed.length, 40);
});

test('rows stop at the limit of the run itself, and it says which limit it was', async () => {
    const { actor, state } = fakeActor({ prices: { [DATASET_ITEM_EVENT]: 0.00025 } });
    const sink = createSink(actor, { log: quietLog, maxResults: 20 });
    assert.deepEqual(await sink.push(rows(35)), { accepted: 20, stop: true, reason: 'max_results' });
    assert.equal(sink.capacity(), 0);
    assert.equal(state.pushed.length, 20);
});

test('a custom result event is charged for exactly the rows saved', async () => {
    const { actor, state } = fakeActor({ prices: { [CUSTOM_EVENT]: 0.0003 }, budget: 0.003 });
    const sink = createSink(actor, { log: quietLog });
    assert.equal(sink.eventName, CUSTOM_EVENT);
    assert.deepEqual(await sink.push(rows(15)), { accepted: 10, stop: true, reason: 'charge_limit' });
    assert.deepEqual(state.charged, { [CUSTOM_EVENT]: 10 });
    assert.equal(state.pushed.length, 10);
});

test('discount tiers: the highest tier price is used, so the maximum charge is never passed', async () => {
    const pricing = JSON.stringify({
        pricingModel: 'PAY_PER_EVENT',
        pricingPerEvent: {
            actorChargeEvents: {
                [DATASET_ITEM_EVENT]: { eventTieredPricingUsd: { FREE: { tieredEventPriceUsd: 0.00025 }, GOLD: { tieredEventPriceUsd: 0.0002 } } },
            },
        },
    });
    assert.equal(highestTierPrice(pricing, DATASET_ITEM_EVENT), 0.00025);
    assert.equal(highestTierPrice(pricing, 'other'), null);
    assert.equal(highestTierPrice('not json', DATASET_ITEM_EVENT), null);
    const { actor } = fakeActor({ prices: { [DATASET_ITEM_EVENT]: undefined }, budget: 0.01 });
    const sink = createSink(actor, { log: quietLog, env: { APIFY_ACTOR_PRICING_INFO: pricing } });
    assert.equal(sink.billable, true);
    assert.equal(sink.capacity(), 40);
    assert.deepEqual(await sink.push(rows(60)), { accepted: 40, stop: true, reason: 'charge_limit' });
});

test('without per-result pricing the run is not billable', () => {
    assert.equal(createSink(fakeActor({ isPayPerEvent: false }).actor, { log: quietLog }).billable, false);
    assert.equal(createSink(fakeActor({ prices: { 'apify-actor-start': 0.00005 } }).actor, { log: quietLog }).billable, false);
    assert.equal(createSink({ pushData: async () => {} }, { log: quietLog }).billable, false);
    const broken = { getChargingManager: () => { throw new Error('not initialized'); }, pushData: async () => {} };
    assert.equal(createSink(broken, { log: quietLog, maxResults: 5 }).capacity(), 5);
});
