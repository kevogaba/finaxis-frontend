import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { IDS, KYC_IDS, MEMBER_IDS } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const SECOND = '1e000000-0000-4000-8000-000000000002';
const SECOND_ID = '11234562';
const DORMANT_ID = '11234563';

async function reader(
  request: APIRequestContext,
  scenario: Parameters<typeof contextFor>[1] = 'members-imported',
) {
  const headers = await contextFor(request, scenario, IDS.headOffice);
  const get = async <T>(path: string) =>
    (await (await request.get(api(path), { headers })).json()) as T;
  const post = (path: string, data: Record<string, unknown>) =>
    request.post(api(path), { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data });
  /** Checks the member's national ID, as its record stands now. */
  const check = async (memberId: string, number: string) => {
    const { row_version } = await get<{ row_version: number }>(`/members/${memberId}`);
    const { identifiers } = await get<{ identifiers: { id: string; identifier_type: string }[] }>(
      `/members/${memberId}/identifiers`,
    );
    const id = identifiers.find((held) => held.identifier_type === 'NATIONAL_ID')?.id;
    return post(`/members/${memberId}/identifiers/${id}/verifications`, {
      row_version,
      outcome: 'VERIFIED',
      document_seen: 'NATIONAL_ID_CARD',
      document_number: number,
    });
  };
  return { get, post, check };
}

const codeOf = async (response: APIResponse) => [
  response.status(),
  ((await response.json()) as { code?: string }).code,
];

test.describe('fake API imported members (platform #549)', () => {
  test('approves a review only once every number was checked', async ({ request }) => {
    const { get, post, check } = await reader(request);
    const approve = () =>
      post(`/members/${SECOND}/kyc-reviews/${KYC_IDS.toDecide}/approve`, { row_version: 1 });
    expect(await codeOf(await approve())).toEqual([422, 'member.identifier_not_verified']);
    expect((await check(SECOND, SECOND_ID)).status()).toBe(201);
    expect(await codeOf(await check(SECOND, SECOND_ID))).toEqual([
      409,
      'member.identifier_already_verified',
    ]);
    expect((await approve()).status()).toBe(200);
    const { current } = await get<{ current: { given_on: string | null }[] }>(
      `/members/${SECOND}/consents`,
    );
    expect(current.map((entry) => entry.given_on)).toEqual(['03-02-2019']);
  });

  test('keeps whoever imported a member from checking them, while the switch is on', async ({
    request,
  }) => {
    const { check } = await reader(request);
    expect(await codeOf(await check(MEMBER_IDS.dormant, DORMANT_ID))).toEqual([
      403,
      'member.verifier_is_maker',
    ]);
    const alone = await reader(request, 'members-imported-alone');
    expect((await alone.check(MEMBER_IDS.dormant, DORMANT_ID)).status()).toBe(201);
  });

  test('checks nobody else in the society', async ({ request }) => {
    const { check } = await reader(request);
    expect(await codeOf(await check(MEMBER_IDS.recorded, '1'))).toEqual([
      409,
      'member.not_submitted',
    ]);
  });
});
