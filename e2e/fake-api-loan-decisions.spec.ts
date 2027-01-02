import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { APPLICATION_IDS, type ScenarioName } from './fake-api/scenarios.mts';
import { api, contextFor } from './support/fake-api';

interface Body {
  code: string;
  status: string;
  row_version: number;
  application: Record<string, unknown>;
  stages: { stage_type: string; status: string; decisions: unknown[] }[];
  provisional: boolean;
}

async function client(request: APIRequestContext, scenario: ScenarioName = 'loan-decisions') {
  const headers = await contextFor(request, scenario, null);
  const url = (path: string) => api(`/loan-applications/${path}`);
  const get = async (path: string) => {
    const response = await request.get(url(path), { headers });
    return (await response.json()) as Body;
  };
  /** Says something on the version that is there now. */
  const decide = async (id: string, given: Record<string, unknown>) => {
    const { application } = await get(id);
    const response = await request.post(url(`${id}/decisions`), {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { row_version: application.row_version, no_interest_declared: true, ...given },
    });
    return { status: response.status(), body: (await response.json()) as Body };
  };
  return { get, decide };
}

test.describe('decisions on loans on the fake API', () => {
  test('the last yes makes the offer, for the amount agreed to', async ({ request }) => {
    const { get, decide } = await client(request);
    const id = APPLICATION_IDS.toApprove;
    expect((await decide(id, { outcome: 'CONFIRM' })).body.code).toBe('lending.decision_invalid');
    expect((await decide(id, { outcome: 'APPROVE', amount: '48001' })).body.code).toBe(
      'lending.decision_invalid',
    );
    expect((await decide(id, { outcome: 'APPROVE', amount: '40000' })).status).toBe(400); // no reason
    const said = await decide(id, {
      ...{ outcome: 'APPROVE', amount: '40000', reason: 'Enough for the tank.' },
    });
    expect(said).toMatchObject({ status: 200, body: { status: 'OFFERED' } });
    expect((await get(id)).application).toMatchObject({
      ...{ approved_amount: '40000.00', requested_amount: '48000.00', decided_on: '07-09-2026' },
    });
    expect((await decide(id, { outcome: 'APPROVE' })).body.code).toBe(
      'lending.application_wrong_state',
    );
  });

  test('nobody decides who took part, has an interest or has no limit', async ({ request }) => {
    const { decide } = await client(request);
    const yes = { outcome: 'APPROVE' };
    expect((await decide(APPLICATION_IDS.own, yes)).body.code).toBe('lending.decider_took_part');
    expect(
      (await decide(APPLICATION_IDS.toApprove, { ...yes, no_interest_declared: false })).body.code,
    ).toBe('lending.interest_not_declared');
    const { decide: without } = await client(request, 'loan-decisions-no-limit');
    expect(await without(APPLICATION_IDS.toApprove, yes)).toMatchObject({
      ...{ status: 403, body: { code: 'lending.authority_limit_exceeded' } },
    });
  });

  test('sending back ends the round, and refusing tells why', async ({ request }) => {
    const { get, decide } = await client(request);
    const id = APPLICATION_IDS.overdue;
    const back = { outcome: 'RETURN', reason: 'Attach the payslip.' };
    expect((await decide(id, back)).body.status).toBe('DRAFT');
    const { application, stages } = await get(id);
    expect(application).toMatchObject({ status_reason: 'Attach the payslip.', flags: [] });
    expect(stages.map(({ status }) => status)).toEqual([
      'RETURNED',
      'SKIPPED',
      'SKIPPED',
      'SKIPPED',
    ]);
    const no = { outcome: 'REJECT', reason: 'Too little income.' };
    expect((await decide(APPLICATION_IDS.toApprove, no)).body.code).toBe(
      'lending.decision_invalid',
    );
    expect(
      (await decide(APPLICATION_IDS.toApprove, { ...no, refusal_code: 'INCOME_TOO_LOW' })).body
        .status,
    ).toBe('REJECTED');
  });

  test('the appraisal is kept with its yes, and the next step opens', async ({ request }) => {
    const { get, decide } = await client(request);
    const id = APPLICATION_IDS.overdue;
    expect((await get(`${id}/appraisal`)).provisional).toBe(true);
    expect((await decide(id, { outcome: 'CONFIRM' })).status).toBe(200);
    expect((await get(id)).stages.map(({ status }) => status)).toEqual([
      ...['PASSED', 'OPEN', 'WAITING', 'WAITING'],
    ]);
    expect((await get(`${id}/appraisal`)).provisional).toBe(false);
  });

  test('a committee names every failed check once, and waits for its votes', async ({
    request,
  }) => {
    const first = await client(request, 'loan-applications');
    const id = APPLICATION_IDS.westlands;
    expect((await first.decide(id, { outcome: 'APPROVE' })).body.code).toBe(
      'lending.decision_invalid',
    );
    const all = {
      outcome: 'APPROVE',
      overridden_rules: ['DEPOSIT_MULTIPLE', 'NET_PAY'],
      reason: 'Well known.',
    };
    expect(await first.decide(id, all)).toMatchObject({
      status: 200,
      body: { status: 'IN_REVIEW' },
    });
    const second = await client(request);
    expect((await second.decide(id, all)).body.code).toBe('lending.decision_invalid'); // named before
    expect((await second.decide(id, { outcome: 'APPROVE' })).status).toBe(200);
    expect((await second.get(id)).stages.at(-1)).toMatchObject({ status: 'OPEN' });
  });

  test('security that nobody can confirm holds a loan up', async ({ request }) => {
    const { decide } = await client(request);
    expect((await decide(APPLICATION_IDS.unsecured, { outcome: 'CONFIRM' })).body.code).toBe(
      'lending.security_provider_missing',
    );
  });
});
