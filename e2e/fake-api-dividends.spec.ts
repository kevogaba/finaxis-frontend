import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { DIVIDEND_IDS, SHARE_ACCOUNT_IDS, SHARE_IDS } from './fake-api/scenarios.mts';
import type { ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const CURRENT = `/dividend-declarations/${DIVIDEND_IDS.current}`;

/** One caller of one scenario, with a fresh key on every write. */
async function caller(request: APIRequestContext, scenario: ScenarioName) {
  const headers = await contextFor(request, scenario, null);
  const answer = async (response: Awaited<ReturnType<APIRequestContext['fetch']>>) => ({
    status: response.status(),
    body: (await response.json()) as Record<string, unknown>,
  });
  return {
    read: async (path: string) => answer(await request.get(api(path), { headers })),
    send: async (path: string, data: object = {}, method = 'POST') =>
      answer(
        await request.fetch(api(path), {
          method,
          headers: { ...headers, 'Idempotency-Key': randomUUID() },
          data,
        }),
      ),
  };
}

test.describe('fake API dividends (platform #559, #562, #564)', () => {
  test('declares one from a surplus, and works it out before it can be submitted', async ({
    request,
  }) => {
    const { read, send } = await caller(request, 'dividends-to-declare');
    const rates = [{ share_product_id: SHARE_IDS.ordinary, rate_percent: '12.5' }];
    const declare = (body: object) =>
      send('/dividend-declarations', { appropriation_id: DIVIDEND_IDS.surplus2025, ...body });

    expect((await declare({ rates: [] })).body.code).toBe('shares.dividend_rates_invalid');
    const made = await declare({ rates });
    expect(made).toMatchObject({ status: 201, body: { status: 'DRAFT', computing: true } });
    expect(await declare({ rates })).toMatchObject({
      status: 409,
      body: { code: 'shares.dividend_already_declared' },
    });

    const path = `/dividend-declarations/${String(made.body.id)}`;
    expect((await send(`${path}/submit`)).body.code).toBe('shares.dividend_not_computed');
    expect((await read(path)).body).toMatchObject({ computing: true, total_declared: null });
    expect((await read(path)).body).toMatchObject({ computing: false });
    expect((await send(`${path}/submit`)).body.code).toBe(
      'shares.dividend_capital_evidence_missing',
    );
  });

  test('totals the figures: the tax before the approval, the members’ part after it', async ({
    request,
  }) => {
    const pending = await caller(request, 'dividends-pending');
    expect((await pending.read(`${CURRENT}/totals`)).body).toMatchObject({
      gross: { accounts: 4, amount: '7475.00' },
      withholding_tax_percent: '5.0000',
      withholding_tax: '373.75',
      after_tax: '7101.25',
      net: null,
      still_owed: null,
    });
    const noTax = await caller(request, 'dividends-no-tax');
    expect((await noTax.read(`${CURRENT}/totals`)).body).toMatchObject({
      withholding_tax: null,
      after_tax: null,
    });
    expect((await noTax.send(`${CURRENT}/approve`)).body.code).toBe('regulatory.parameter_missing');
  });

  test('posts an approved dividend, and pays only what can leave today', async ({ request }) => {
    const { read, send } = await caller(request, 'dividends-posted');
    expect((await read(`${CURRENT}/totals`)).body).toMatchObject({
      arrears_to_shares: '500.00',
      paid_out: [],
      still_owed: { accounts: 4, amount: '7101.25' },
    });
    expect((await send(`${CURRENT}/pay-out`)).status).toBe(200);
    const unpaid = (await read(`${CURRENT}/allocations?payout_route=PAYABLE`)).body.items;
    expect(unpaid).toMatchObject([{ share_account_id: SHARE_ACCOUNT_IDS.westlands }]);
    expect(await send(`${CURRENT}/reverse`, { reason: 'Wrong rates' })).toMatchObject({
      status: 409,
      body: { code: 'shares.dividend_not_reversible' },
    });
  });

  test('asks for a second person until the setting is off, and never on a reversal', async ({
    request,
  }) => {
    const own = await caller(request, 'dividends-own');
    expect(await own.send(`${CURRENT}/approve`)).toMatchObject({
      status: 403,
      body: { code: 'shares.dividend_self_decision' },
    });
    const off = await caller(request, 'dividends-own-approval');
    expect((await off.send(`${CURRENT}/approve`)).body.status).toBe('APPROVED');
    expect((await off.read(CURRENT)).body.status).toBe('APPROVED');
    expect((await off.read(CURRENT)).body).toMatchObject({
      status: 'POSTED',
      decision: { self_approved: true },
    });
    expect((await off.send(`${CURRENT}/reverse`, { reason: 'Wrong rates' })).body.code).toBe(
      'shares.dividend_self_decision',
    );
  });

  test('shows a reader the dividends and lets them change nothing', async ({ request }) => {
    const { read, send } = await caller(request, 'dividends-reader');
    expect((await read('/dividend-declarations?status=POSTED')).body.items).toHaveLength(1);
    expect((await send(`${CURRENT}/approve`)).status).toBe(403);
    expect((await send(`${CURRENT}/cancel`)).status).toBe(403);
  });
});
