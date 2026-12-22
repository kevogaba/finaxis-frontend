import { expect, test } from '@playwright/test';
import { BUSINESS_CALENDAR_IDS, IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const HOLIDAYS = '/tenant/business-calendar/holidays';
const CLOSURES = '/tenant/business-calendar/closures';
const WHOLE = BUSINESS_CALENDAR_IDS.wholeInstitution;
const WESTLANDS = BUSINESS_CALENDAR_IDS.westlands;
const HEAD_OFFICE = BUSINESS_CALENDAR_IDS.headOffice;
const UNKNOWN = '1a7fffff-0000-4000-8000-00000000ffff';
const MISSING_VIEW = 'Missing permission: business_calendar.view.';

test.describe('fake API business calendar (platform #507, V62)', () => {
  test('lists the closures by date with the wire shape, and pages the envelope', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'business-calendar', null);
    const body = (await (await request.get(api(CLOSURES), { headers })).json()) as {
      items: { id: string; closure_date: string }[];
      page: Record<string, unknown>;
    };
    expect(body.items.map((item) => item.id)).toEqual([WHOLE, WESTLANDS, HEAD_OFFICE]);
    expect(body.items.map((item) => item.closure_date)).toEqual([
      '05-10-2026',
      '12-10-2026',
      '02-11-2026',
    ]);
    expect(body.page).toEqual({
      number: 0,
      size: 25,
      total_items: 3,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    });
    const whole = body.items[0];
    expect(whole).toEqual({
      id: WHOLE,
      branch_id: null,
      closure_date: '05-10-2026',
      reason: 'Systems migration weekend',
      status: 'APPROVED',
      proposed_by: IDS.jane,
      proposed_at: '2026-07-01T08:00:00Z',
      decided_by: IDS.checker,
      decided_at: '2026-07-24T08:00:00Z',
      decision_reason: null,
      cancelled_by: null,
      cancelled_at: null,
      cancellation_reason: null,
    });
  });

  test('filters closures by branch and status, and by an inclusive dd-MM-yyyy window', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'business-calendar', null);
    const ids = async (query: string) =>
      (
        (await (await request.get(api(`${CLOSURES}?${query}`), { headers })).json()) as {
          items: { id: string }[];
        }
      ).items.map((item) => item.id);

    expect(await ids(`branch_id=${IDS.westlands}`)).toEqual([WESTLANDS]);
    expect(await ids('status=REJECTED')).toEqual([HEAD_OFFICE]);
    expect(await ids('from=06-10-2026&to=12-10-2026')).toEqual([WESTLANDS]);
    expect(await ids('from=05-10-2026&to=05-10-2026')).toEqual([WHOLE]);
  });

  test('refuses an unknown status, a malformed branch id, an ISO date and a reversed window as 400 invalid_parameter', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'business-calendar', null);
    for (const query of [
      'status=DRAFT',
      'branch_id=not-a-uuid',
      'from=2026-10-01',
      'from=12-10-2026&to=05-10-2026',
      'size=101',
    ]) {
      const response = await request.get(api(`${CLOSURES}?${query}`), { headers });
      expect(response.status(), query).toBe(400);
      expect(await response.json(), query).toMatchObject({ code: 'invalid_parameter' });
    }
  });

  test('lists the ACTIVE holidays of the tenant market only, by date, and filters them by window', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'business-calendar', null);
    const body = (await (await request.get(api(HOLIDAYS), { headers })).json()) as {
      items: { name: string; holiday_date: string; status: string; market_code: string }[];
      page: { total_items: number };
    };
    expect(body.items.map((item) => item.holiday_date)).toEqual([
      '01-01-2027',
      '01-05-2027',
      '01-06-2027',
      '20-10-2027',
      '12-12-2027',
      '25-12-2027',
      '26-12-2027',
    ]);
    expect(body.items.every((item) => item.status === 'ACTIVE' && item.market_code === 'KE')).toBe(
      true,
    );
    expect(body.page.total_items).toBe(7);
    expect(body.items[0]).toMatchObject({
      name: "New Year's Day",
      holiday_date: '01-01-2027',
      market_code: 'KE',
      status: 'ACTIVE',
      source_citation: expect.any(String),
    });

    const december = (await (
      await request.get(api(`${HOLIDAYS}?from=01-12-2027&to=31-12-2027`), { headers })
    ).json()) as { items: { name: string }[] };
    expect(december.items.map((item) => item.name)).toEqual([
      'Jamhuri Day',
      'Christmas Day',
      'Boxing Day',
    ]);
    const reversed = await request.get(api(`${HOLIDAYS}?from=31-12-2027&to=01-12-2027`), {
      headers,
    });
    expect(reversed.status()).toBe(400);
  });

  test('shows a branch-scoped holder its branch and every institution-wide closure, and no other branch', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'business-calendar-branch-scoped', null);
    const list = (await (await request.get(api(CLOSURES), { headers })).json()) as {
      items: { id: string }[];
      page: { total_items: number };
    };
    expect(list.items.map((item) => item.id)).toEqual([WHOLE, WESTLANDS]);
    expect(list.page.total_items).toBe(2);

    const otherBranch = await request.get(api(`${CLOSURES}?branch_id=${HEAD_OFFICE}`), {
      headers,
    });
    expect(otherBranch.status()).toBe(200);
    expect(await otherBranch.json()).toMatchObject({ items: [], page: { total_items: 0 } });

    // A closure the holder may not see is the same unnamed 403 as an unknown id.
    for (const id of [HEAD_OFFICE, UNKNOWN]) {
      const response = await request.get(api(`${CLOSURES}/${id}`), { headers });
      expect(response.status(), id).toBe(403);
      expect(await response.json(), id).toMatchObject({ code: 'forbidden' });
    }
    // The holidays are the market's, which any holder of the view sees.
    expect(
      ((await (await request.get(api(HOLIDAYS), { headers })).json()) as { items: unknown[] })
        .items,
    ).toHaveLength(7);
  });

  test('reads one closure, and answers an unknown id 404 only to a tenant-wide holder', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'business-calendar', null);
    const read = await request.get(api(`${CLOSURES}/${WESTLANDS}`), { headers });
    expect(read.status()).toBe(200);
    expect(await read.json()).toMatchObject({
      id: WESTLANDS,
      branch_id: IDS.westlands,
      status: 'PENDING',
      closure_date: '12-10-2026',
    });
    const unknown = await request.get(api(`${CLOSURES}/${UNKNOWN}`), { headers });
    expect(unknown.status()).toBe(404);
    expect(await unknown.json()).toMatchObject({ code: 'resource_not_found' });
  });

  test('names the missing view to a holder of it nowhere, before any page bound', async ({
    request,
  }) => {
    const headers = await contextFor(request, 'business-calendar-denied', null);
    for (const path of [`${CLOSURES}?size=101`, `${HOLIDAYS}?size=101`, `${CLOSURES}/${WHOLE}`]) {
      const response = await request.get(api(path), { headers });
      expect(response.status(), path).toBe(403);
      expect(await response.json(), path).toMatchObject({
        code: 'forbidden',
        detail: MISSING_VIEW,
      });
    }
  });

  test('answers an empty calendar with an empty page', async ({ request }) => {
    const headers = await contextFor(request, 'business-calendar-empty', null);
    expect(await (await request.get(api(CLOSURES), { headers })).json()).toMatchObject({
      items: [],
      page: { total_items: 0 },
    });
    expect(await (await request.get(api(HOLIDAYS), { headers })).json()).toMatchObject({
      items: [],
      page: { total_items: 0 },
    });
  });
});
