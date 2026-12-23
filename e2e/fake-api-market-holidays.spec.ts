import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { IDS, PLATFORM_HOLIDAY_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/platform/market-holidays';

/** A mutation with its own Idempotency-Key, as the form mints one per mount. */
const send = (
  request: Parameters<typeof contextFor>[0],
  method: 'post' | 'patch',
  headers: Record<string, string>,
  path: string,
  data?: unknown,
  key: string = randomUUID(),
) =>
  request[method](api(path), {
    headers: { ...headers, 'Idempotency-Key': key },
    ...(data === undefined ? {} : { data }),
  });

const codeOf = async (response: { json: () => Promise<unknown> }) =>
  ((await response.json()) as { code: string }).code;

/** The fixed fixtures the scenario seeds: the reached date of Kenya is 08-09-2026 (Acme). */
const KE_NEW_YEAR_2027 = '01-01-2027';
/** Kenya's 2026 New Year's Day: reached, so renameable but not cancellable. */
const KE_PAST_HOLIDAY_ID = PLATFORM_HOLIDAY_IDS.kenya2026;

test.describe('fake API market holidays (platform #507, ADR 0060 Q7)', () => {
  test('lists the holidays of a market by date, filtered and paged', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);

    const kenya = await request.get(api(`${PATH}?market_code=KE&status=ACTIVE&size=10`), {
      headers,
    });
    expect(kenya.status()).toBe(200);
    const first = (await kenya.json()) as {
      items: { market_code: string; holiday_date: string; status: string }[];
      page: { total_items: number; total_pages: number; has_next: boolean };
    };
    // Eleven ACTIVE Kenyan holidays: the 2026 day, seven of 2027, three fixtures.
    expect(first.page.total_items).toBe(11);
    expect(first.page.total_pages).toBe(2);
    expect(first.page.has_next).toBe(true);
    expect(first.items[0]).toMatchObject({ market_code: 'KE', holiday_date: '01-01-2026' });
    expect(first.items.every((item) => item.status === 'ACTIVE')).toBe(true);

    const window = await request.get(api(`${PATH}?from=01-01-2027&to=31-01-2027`), { headers });
    const inWindow = (await window.json()) as { items: { holiday_date: string }[] };
    expect(inWindow.items.map((item) => item.holiday_date)).toEqual(['01-01-2027']);
  });

  test('refuses a malformed filter or window with a 400 before it reads anything', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);

    const lower = await request.get(api(`${PATH}?market_code=ke`), { headers });
    expect(lower.status()).toBe(400);
    expect(await codeOf(lower)).toBe('invalid_parameter');

    const status = await request.get(api(`${PATH}?status=DRAFT`), { headers });
    expect(status.status()).toBe(400);
    expect(await codeOf(status)).toBe('invalid_parameter');

    const impossible = await request.get(api(`${PATH}?from=31-02-2027`), { headers });
    expect(impossible.status()).toBe(400);
    expect(await codeOf(impossible)).toBe('invalid_parameter');

    const inverted = await request.get(api(`${PATH}?from=02-01-2027&to=01-01-2027`), { headers });
    expect(inverted.status()).toBe(400);
    expect(await codeOf(inverted)).toBe('invalid_parameter');
  });

  test('refuses a read to a caller without business_calendar.view, naming it', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'platform-operator', null, IDS.platformOrganisation);

    const response = await request.get(api(PATH), { headers });
    expect(response.status()).toBe(403);
    expect(await codeOf(response)).toBe('forbidden');
  });

  test('creates an ACTIVE holiday at once, and replays the same key', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);
    const body = {
      market_code: 'KE',
      holiday_date: '10-03-2027',
      name: 'Fixture holiday added',
      source_citation: 'Gazette Notice 9001 of 2026',
    };
    const key = randomUUID();

    const created = await send(request, 'post', headers, PATH, body, key);
    expect(created.status()).toBe(201);
    const holiday = (await created.json()) as {
      id: string;
      market_code: string;
      holiday_date: string;
      status: string;
    };
    expect(holiday).toMatchObject({
      market_code: 'KE',
      holiday_date: '10-03-2027',
      status: 'ACTIVE',
    });

    // The same key with the same body answers the first result: one holiday, the same id.
    const replay = await send(request, 'post', headers, PATH, body, key);
    expect(replay.status()).toBe(201);
    expect(((await replay.json()) as { id: string }).id).toBe(holiday.id);

    const read = await request.get(api(`${PATH}/${holiday.id}`), { headers });
    expect(read.status()).toBe(200);
  });

  test('refuses a holiday with the platform codes, in the platform order', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);
    const valid = {
      market_code: 'KE',
      holiday_date: '10-03-2027',
      name: 'Fixture holiday',
      source_citation: 'Gazette Notice 9001 of 2026',
    };

    // A lower-case market or a blank name is the DTO's 400, before any service check.
    const lower = await send(request, 'post', headers, PATH, { ...valid, market_code: 'ke' });
    expect(lower.status()).toBe(400);
    expect(await codeOf(lower)).toBe('validation_failed');
    const blank = await send(request, 'post', headers, PATH, { ...valid, name: '   ' });
    expect(blank.status()).toBe(400);
    expect(await codeOf(blank)).toBe('validation_failed');

    // A date that does not exist is an unreadable body.
    const impossible = await send(request, 'post', headers, PATH, {
      ...valid,
      holiday_date: '31-02-2027',
    });
    expect(impossible.status()).toBe(400);
    expect(await codeOf(impossible)).toBe('invalid_json');

    const notIso = await send(request, 'post', headers, PATH, { ...valid, market_code: 'ZZ' });
    expect(notIso.status()).toBe(422);
    expect(await codeOf(notIso)).toBe('lifecycle.market_holiday_market_invalid');

    const longName = await send(request, 'post', headers, PATH, {
      ...valid,
      name: 'n'.repeat(201),
    });
    expect(longName.status()).toBe(422);
    expect(await codeOf(longName)).toBe('lifecycle.market_holiday_text_invalid');

    // A date on or before the market's reached date (08-09-2026) is not future.
    const reached = await send(request, 'post', headers, PATH, {
      ...valid,
      holiday_date: '08-09-2026',
    });
    expect(reached.status()).toBe(422);
    expect(await codeOf(reached)).toBe('lifecycle.market_holiday_date_not_future');

    const existing = await send(request, 'post', headers, PATH, {
      ...valid,
      holiday_date: KE_NEW_YEAR_2027,
    });
    expect(existing.status()).toBe(409);
    expect(await codeOf(existing)).toBe('lifecycle.market_holiday_exists');
  });

  test('refuses a create to a caller without market_holiday.manage, naming it', async ({
    request,
  }) => {
    const headers = await contextFor(
      request,
      'market-holidays-read-only',
      null,
      IDS.platformOrganisation,
    );

    const response = await send(request, 'post', headers, PATH, {
      market_code: 'KE',
      holiday_date: '10-03-2027',
      name: 'Fixture holiday',
      source_citation: 'Gazette Notice 9001 of 2026',
    });
    expect(response.status()).toBe(403);
    expect(await codeOf(response)).toBe('forbidden');
  });

  test('renames an ACTIVE holiday, and writes nothing for the name it already has', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);
    const id = KE_PAST_HOLIDAY_ID;

    const renamed = await send(request, 'patch', headers, `${PATH}/${id}`, {
      name: "New Year's Day (renamed)",
    });
    expect(renamed.status()).toBe(200);
    expect(await renamed.json()).toMatchObject({
      id,
      name: "New Year's Day (renamed)",
      holiday_date: '01-01-2026',
    });

    const same = await send(request, 'patch', headers, `${PATH}/${id}`, {
      name: "New Year's Day (renamed)",
    });
    expect(same.status()).toBe(200);
  });

  test('refuses a rename of a cancelled, unknown or blank holiday', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);
    const cancelled = PLATFORM_HOLIDAY_IDS.cancelled;

    const notActive = await send(request, 'patch', headers, `${PATH}/${cancelled}`, {
      name: 'Anything',
    });
    expect(notActive.status()).toBe(409);
    expect(await codeOf(notActive)).toBe('lifecycle.market_holiday_not_active');

    const unknown = await send(request, 'patch', headers, `${PATH}/${randomUUID()}`, {
      name: 'Anything',
    });
    expect(unknown.status()).toBe(404);
    expect(await codeOf(unknown)).toBe('resource_not_found');

    const blank = await send(request, 'patch', headers, `${PATH}/${KE_PAST_HOLIDAY_ID}`, {
      name: '  ',
    });
    expect(blank.status()).toBe(400);
    expect(await codeOf(blank)).toBe('validation_failed');
  });

  test('cancels an ACTIVE holiday the market has not reached, once', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);
    const upcoming = PLATFORM_HOLIDAY_IDS.fixtureB;

    const cancelled = await send(request, 'post', headers, `${PATH}/${upcoming}/cancel`);
    expect(cancelled.status()).toBe(200);
    expect(await cancelled.json()).toMatchObject({ id: upcoming, status: 'CANCELLED' });

    const again = await send(request, 'post', headers, `${PATH}/${upcoming}/cancel`);
    expect(again.status()).toBe(409);
    expect(await codeOf(again)).toBe('lifecycle.market_holiday_not_active');
  });

  test('refuses to cancel a holiday whose date the market has reached', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);

    const reached = await send(request, 'post', headers, `${PATH}/${KE_PAST_HOLIDAY_ID}/cancel`);
    expect(reached.status()).toBe(422);
    expect(await codeOf(reached)).toBe('lifecycle.market_holiday_date_not_future');
  });
});

test.describe('fake API market holidays: check order and the tomorrow rule', () => {
  test('checks the permission before the filters, and the filters before the platform context', async ({
    request,
  }) => {
    // No view, a malformed filter: the permission is named first, not the filter.
    const denied = await request.get(api(`${PATH}?market_code=ke`), {
      headers: await contextFor(request, 'platform-operator', null, IDS.platformOrganisation),
    });
    expect(denied.status()).toBe(403);
    expect(await codeOf(denied)).toBe('forbidden');

    // A tenant caller with the view: a malformed filter is refused before the context is.
    const tenant = await contextFor(request, 'business-calendar', null);
    const badFilter = await request.get(api(`${PATH}?market_code=ke`), { headers: tenant });
    expect(badFilter.status()).toBe(400);
    expect(await codeOf(badFilter)).toBe('invalid_parameter');

    // A valid list from a tenant context is refused for the platform context, named.
    const notPlatform = await request.get(api(PATH), { headers: tenant });
    expect(notPlatform.status()).toBe(403);
    expect(await codeOf(notPlatform)).toBe('platform_context_required');
  });

  test('refuses an empty market_code as malformed, not as no filter', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);

    const response = await request.get(api(`${PATH}?market_code=`), { headers });
    expect(response.status()).toBe(400);
    expect(await codeOf(response)).toBe('invalid_parameter');
  });

  test('refuses a malformed holiday id before the permission gate', async ({ request }) => {
    const headers = await contextFor(request, 'platform-operator', null, IDS.platformOrganisation);

    const response = await request.get(api(`${PATH}/not-a-uuid`), { headers });
    expect(response.status()).toBe(400);
    expect(await codeOf(response)).toBe('invalid_parameter');
  });

  test('binds a create body before the permission gate', async ({ request }) => {
    const headers = await contextFor(request, 'platform-operator', null, IDS.platformOrganisation);

    const response = await send(request, 'post', headers, PATH, {
      market_code: 'ke',
      holiday_date: '10-03-2027',
      name: 'Fixture holiday',
      source_citation: 'Gazette Notice 9001 of 2026',
    });
    expect(response.status()).toBe(400);
    expect(await codeOf(response)).toBe('validation_failed');
  });

  test('names the permission before the platform context on a create', async ({ request }) => {
    // A tenant administrator holds the calendar's tenant codes, not market_holiday.manage.
    const tenant = await contextFor(request, 'business-calendar', null);

    const response = await send(request, 'post', tenant, PATH, {
      market_code: 'KE',
      holiday_date: '10-03-2027',
      name: 'Fixture holiday',
      source_citation: 'Gazette Notice 9001 of 2026',
    });
    expect(response.status()).toBe(403);
    expect(await codeOf(response)).toBe('forbidden');
  });

  test('refuses a date on or before the day after the fake today, and accepts the day after that', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);
    const body = (date: string) => ({
      market_code: 'KE',
      holiday_date: date,
      name: 'Fixture holiday',
      source_citation: 'Gazette Notice 9001 of 2026',
    });

    // FAKE_TODAY is 22-12-2026, so 23-12-2026 is tomorrow: not two days ahead.
    const tomorrow = await send(request, 'post', headers, PATH, body('23-12-2026'));
    expect(tomorrow.status()).toBe(422);
    expect(await codeOf(tomorrow)).toBe('lifecycle.market_holiday_date_not_future');

    const twoDays = await send(request, 'post', headers, PATH, body('24-12-2026'));
    expect(twoDays.status()).toBe(201);
  });

  test('refuses a region the platform ISO list does not name', async ({ request }) => {
    const headers = await contextFor(request, 'market-holidays', null, IDS.platformOrganisation);

    const response = await send(request, 'post', headers, PATH, {
      market_code: 'XK',
      holiday_date: '10-03-2027',
      name: 'Fixture holiday',
      source_citation: 'Gazette Notice 9001 of 2026',
    });
    expect(response.status()).toBe(422);
    expect(await codeOf(response)).toBe('lifecycle.market_holiday_market_invalid');
  });
});
