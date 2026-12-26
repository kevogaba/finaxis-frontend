import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { IDS, KYC_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const SECOND = '1e000000-0000-4000-8000-000000000002';
const COMPANY = '1e000000-0000-4000-8000-000000000025';
const of = (memberId: string, rest = '') => `/members/${memberId}/kyc-reviews${rest}`;

/** Jane, at Head Office unless told otherwise. */
async function reader(request: APIRequestContext, branch: string | null = IDS.headOffice) {
  const headers = await contextFor(request, 'members-kyc', branch);
  const get = (path: string) => request.get(api(path), { headers });
  return {
    get,
    json: async (path: string) => (await (await get(path)).json()) as Record<string, unknown>,
    send: (path: string, data: Record<string, unknown>) =>
      request.post(api(path), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data }),
  };
}

const codeOf = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];
const idsOf = async (response: APIResponse) =>
  ((await response.json()) as { items: { id: string }[] }).items.map(({ id }) => id);

test.describe('fake API KYC reviews (platform #546)', () => {
  test('lists what is still to be done, the earliest due first, and narrows it', async ({
    request,
  }) => {
    const { get, json } = await reader(request);
    expect(await idsOf(await get('/kyc-reviews'))).toEqual([
      KYC_IDS.overdue,
      KYC_IDS.toDecide,
      KYC_IDS.own,
      KYC_IDS.company,
    ]);
    const { items } = (await json('/kyc-reviews?overdue=true')) as { items: unknown[] };
    expect(items).toEqual([
      {
        id: KYC_IDS.overdue,
        member_id: MEMBER_IDS.recorded,
        member_number: 'GF-000001',
        display_name: 'Achieng Sample',
        due_on: '31-08-2026',
        overdue: true,
        status: 'DUE',
        submitted_by: null,
        submitted_at: null,
        row_version: 2,
        people: [],
      },
    ]);
    expect(await idsOf(await get('/kyc-reviews?status=PENDING_APPROVAL'))).toEqual([
      KYC_IDS.toDecide,
      KYC_IDS.own,
    ]);
    // Exclusive.
    expect(await idsOf(await get('/kyc-reviews?due_before=12-09-2026'))).toEqual([KYC_IDS.overdue]);
    expect(await idsOf(await get('/kyc-reviews?overdue=false&due_before=20-09-2026'))).toEqual([
      KYC_IDS.toDecide,
    ]);
    for (const bad of ['status=COMPLETED', 'due_before=2026-09-12', 'overdue=maybe']) {
      expect(await codeOf(await get(`/kyc-reviews?${bad}`))).toEqual([400, 'invalid_parameter']);
    }
  });

  test('takes a review from submitted to done by two people, and dates the next one', async ({
    request,
  }) => {
    const { send, json } = await reader(request);
    const submit = of(MEMBER_IDS.recorded, `/${KYC_IDS.overdue}/submit`);
    expect(await codeOf(await send(submit, { row_version: 1 }))).toEqual([
      409,
      'member.kyc_review_stale',
    ]);
    expect(await (await send(submit, { row_version: 2 })).json()).toEqual({
      id: KYC_IDS.overdue,
      member_id: MEMBER_IDS.recorded,
      status: 'PENDING_APPROVAL',
      row_version: 3,
    });
    expect(await codeOf(await send(submit, { row_version: 3 }))).toEqual([
      409,
      'member.kyc_review_not_due',
    ]);
    // Who submitted it never decides.
    const own = of(MEMBER_IDS.recorded, `/${KYC_IDS.overdue}`);
    expect(await codeOf(await send(`${own}/approve`, { row_version: 3 }))).toEqual([
      403,
      'member.kyc_review_checker_is_submitter',
    ]);
    expect((await send(`${own}/withdraw`, { row_version: 3 })).status()).toBe(200);

    const theirs = of(SECOND, `/${KYC_IDS.toDecide}`);
    expect(await codeOf(await send(`${theirs}/withdraw`, { row_version: 1 }))).toEqual([
      403,
      'member.kyc_review_not_submitter',
    ]);
    expect((await send(`${theirs}/approve`, { row_version: 1 })).status()).toBe(200);
    const { items } = (await json(of(SECOND))) as { items: Record<string, unknown>[] };
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ status: 'DUE', due_on: '07-09-2028' });
    expect(items[1]).toMatchObject({
      status: 'COMPLETED',
      outcome: 'CONFIRMED',
      completed_on: '07-09-2026',
      decided_by: IDS.jane,
    });
  });

  test('sends a review back with a reason', async ({ request }) => {
    const { send, json } = await reader(request);
    const back = of(SECOND, `/${KYC_IDS.toDecide}/return`);
    expect(await codeOf(await send(back, { row_version: 1, reason: ' ' }))).toEqual([
      400,
      'validation_failed',
    ]);
    await send(back, { row_version: 1, reason: 'The photo is old.' });
    const { items } = (await json(of(SECOND))) as { items: Record<string, unknown>[] };
    expect(items[0]).toMatchObject({
      status: 'DUE',
      submitted_by: null,
      return_reason: 'The photo is old.',
    });
  });

  test('refuses a review of somebody whose record is not whole', async ({ request }) => {
    const { send } = await reader(request, IDS.westlands);
    expect(
      await codeOf(await send(of(COMPANY, `/${KYC_IDS.company}/submit`), { row_version: 0 })),
    ).toEqual([422, 'member.entity_identifiers_missing']);
  });

  test('says what a member can do now', async ({ request }) => {
    const { json } = await reader(request);
    const guarantor = (id: string) => json(`/members/${id}/guarantor-eligibility`);
    expect(await guarantor(SECOND)).toEqual({ member_id: SECOND, eligible: true, reasons: [] });
    expect(await guarantor(MEMBER_IDS.recorded)).toMatchObject({
      eligible: false,
      reasons: ['KYC_EXPIRED'],
    });
    expect(await guarantor(MEMBER_IDS.dormant)).toMatchObject({
      eligible: false,
      reasons: ['NOT_ACTIVE', 'DORMANT'],
    });
    expect((await guarantor(COMPANY)).reasons).toContain('NOT_INDIVIDUAL');
    expect(await json(`/members/${MEMBER_IDS.recorded}/standing`)).toEqual({
      member_id: MEMBER_IDS.recorded,
      status: 'ACTIVE',
      kyc_current: false,
      kyc_due_on: '31-08-2026',
      restrictions: ['KYC_EXPIRED'],
      mandate: null,
    });
    expect(await json(`/members/${MEMBER_IDS.dormant}/standing`)).toMatchObject({
      status: 'DORMANT',
      kyc_current: true,
      restrictions: ['NOT_ACTIVE', 'DORMANT'],
    });
    expect(await json(`/members/${COMPANY}/standing`)).toMatchObject({
      restrictions: ['SIGNATORIES_INSUFFICIENT'],
      mandate: {
        mandate_rule: 'ANY_TWO',
        required_signatories: 2,
        counted_signatories: 1,
        mandate_satisfied: false,
      },
    });
    expect(await json(`/members/${MEMBER_IDS.draft}/standing`)).toMatchObject({
      status: 'NOT_ADMITTED',
      kyc_due_on: null,
    });
  });
});
