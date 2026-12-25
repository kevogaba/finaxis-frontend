import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { EMPLOYER_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

const PATH = '/tenant/employers';

interface Wire {
  id: string;
  code: string;
  name: string;
  check_off_code: string | null;
  status: string;
  proposed_name: string | null;
  proposed_check_off_code: string | null;
  proposed_status: string | null;
  decided_by: string | null;
  decision_reason: string | null;
  proposal_withdrawn: boolean;
  row_version: number;
}

async function employers(request: APIRequestContext, scenario: ScenarioName = 'members') {
  const headers = await contextFor(request, scenario, null);
  const get = (path = '') => request.get(api(`${PATH}${path}`), { headers });
  const send = (
    path: string,
    data: Record<string, unknown>,
    method: 'POST' | 'PUT' = 'POST',
    key: string = randomUUID(),
  ) =>
    request.fetch(api(`${PATH}${path}`), {
      method,
      headers: { ...headers, 'Idempotency-Key': key },
      data,
    });
  const codes = async (query: string) =>
    ((await (await get(query)).json()) as { items: Wire[] }).items.map(({ code }) => code);
  return { get, send, codes };
}

type Answer = Awaited<ReturnType<APIRequestContext['get']>>;
const refusal = async (response: Answer) => [
  response.status(),
  ((await response.json()) as { code: string }).code,
];
const wire = async (response: Answer) => (await response.json()) as Wire;

test.describe('fake API employers (platform pull request 775, V84)', () => {
  test('lists by code, and filters by status, by what waits and by a part of the name', async ({
    request,
  }) => {
    const { codes, get } = await employers(request);
    expect(await codes('')).toEqual(['DAIRY-1', 'EXH', 'EXS', 'EXT', 'SCS', 'TEA-01']);
    expect(await codes('?status=ACTIVE')).toEqual(['EXT', 'SCS', 'TEA-01']);
    expect(await codes('?pending=true')).toEqual(['DAIRY-1', 'EXT', 'SCS']);
    expect(await codes('?q=sample&pending=false')).toEqual(['TEA-01']);
    expect(await codes('?q=exh')).toEqual(['EXH']);
    // Neither a check-off code nor a waiting name is searched.
    expect(await codes('?q=TF/100')).toEqual([]);
    expect(await codes('?q=Board')).toEqual([]);
    expect(await refusal(await get('?status=CLOSED'))).toEqual([400, 'invalid_parameter']);
  });

  test('reads with the view held anywhere, and changes tenant-wide only', async ({ request }) => {
    const branch = await employers(request, 'employers-branch-reader');
    expect((await branch.get(`/${EMPLOYER_IDS.tea}`)).status()).toBe(200);
    const deactivate = { row_version: 1 };
    expect(await refusal(await branch.send(`/${EMPLOYER_IDS.tea}/deactivate`, deactivate))).toEqual(
      [403, 'forbidden'],
    );
    const denied = await employers(request, 'members-denied');
    expect(await refusal(await denied.get())).toEqual([403, 'forbidden']);
    const { get } = await employers(request);
    expect(await refusal(await get(`/${randomUUID()}`))).toEqual([404, 'resource_not_found']);
  });

  test('registers one in capitals, once per code and key', async ({ request }) => {
    const { send } = await employers(request);
    const key = randomUUID();
    const body = { code: 'co 1', name: ' New Works ' };
    const created = await send('', body, 'POST', key);
    expect(created.status()).toBe(201);
    const employer = await wire(created);
    expect(employer).toMatchObject({
      code: 'CO1',
      name: 'New Works',
      check_off_code: null,
      status: 'PENDING_APPROVAL',
      row_version: 0,
    });
    expect((await wire(await send('', body, 'POST', key))).id).toBe(employer.id);
    expect(await refusal(await send('', body))).toEqual([409, 'member.employer_code_taken']);
    // A rejected registration frees its code.
    expect((await send('', { code: 'EXS', name: 'Example Stores' })).status()).toBe(201);
    expect(await refusal(await send('', { code: 'A_1', name: 'x' }))).toEqual([
      422,
      'member.employer_value_invalid',
    ]);
    expect(await refusal(await send('', { code: 'A1' }))).toEqual([400, 'validation_failed']);
  });

  test('keeps what is approved until the change is decided', async ({ request }) => {
    const { send } = await employers(request);
    const tea = `/${EMPLOYER_IDS.tea}`;
    const unchanged = { row_version: 1, name: 'Sample Tea Factory', check_off_code: 'tf/100' };
    expect(await refusal(await send(tea, unchanged, 'PUT'))).toEqual([
      422,
      'member.employer_unchanged',
    ]);
    // Left out, the check-off code is proposed for removal.
    const proposed = await wire(
      await send(tea, { row_version: 1, name: 'Sample Tea Factory' }, 'PUT'),
    );
    expect(proposed).toMatchObject({
      check_off_code: 'TF/100',
      proposed_name: 'Sample Tea Factory',
      proposed_check_off_code: null,
      decided_by: null,
      row_version: 2,
    });
    expect(await refusal(await send(`${tea}/deactivate`, { row_version: 1 }))).toEqual([
      409,
      'member.employer_stale',
    ]);
    expect(await refusal(await send(`${tea}/deactivate`, { row_version: 2 }))).toEqual([
      409,
      'member.employer_change_pending',
    ]);
    expect(await refusal(await send(`${tea}/approve`, { row_version: 2 }))).toEqual([
      403,
      'member.employer_self_decision',
    ]);
    expect(await wire(await send(`${tea}/withdraw`, { row_version: 2 }))).toMatchObject({
      check_off_code: 'TF/100',
      proposed_name: null,
      proposal_withdrawn: true,
      row_version: 3,
    });
  });

  test('applies what a second person approves, and drops what they reject', async ({ request }) => {
    const { send } = await employers(request);
    const schools = `/${EMPLOYER_IDS.schools}`;
    expect(await refusal(await send(`${schools}/withdraw`, { row_version: 2 }))).toEqual([
      403,
      'member.employer_not_proposer',
    ]);
    expect(await wire(await send(`${schools}/approve`, { row_version: 2 }))).toMatchObject({
      name: 'Sample County Schools Board',
      check_off_code: 'CS-7',
      status: 'ACTIVE',
      proposed_name: null,
    });
    const dairy = `/${EMPLOYER_IDS.dairy}`;
    expect(await refusal(await send(`${dairy}/reject`, { row_version: 0, reason: ' ' }))).toEqual([
      422,
      'member.employer_reason_required',
    ]);
    const reject = { row_version: 0, reason: 'Unknown.' };
    expect(await wire(await send(`${dairy}/reject`, reject))).toMatchObject({
      status: 'REJECTED',
      decision_reason: 'Unknown.',
    });
    expect(await refusal(await send(`${dairy}/reactivate`, { row_version: 1 }))).toEqual([
      409,
      'member.employer_not_changeable',
    ]);
    const hospital = `/${EMPLOYER_IDS.inactive}`;
    expect(await wire(await send(`${hospital}/reactivate`, { row_version: 1 }))).toMatchObject({
      status: 'INACTIVE',
      proposed_status: 'ACTIVE',
    });
  });
});
