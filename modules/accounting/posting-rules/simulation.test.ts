import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { problemText, totalsOf } from './simulation';

const { apiGet, apiPost, getCurrentContextProfile, service } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  getCurrentContextProfile: vi.fn(),
  service: {
    getPostingRule: vi.fn(),
    getRuleVersion: vi.fn(),
    ruleAccounts: vi.fn(),
    ruleFunctionalCurrency: vi.fn(),
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet, apiPost }));
vi.mock('./posting-rule-service', () => service);

const { dryRunAction, previewVersionAction } = await import('./simulation-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const VERSION = '0c000000-0000-4000-8000-000000000002';
const RULE = '0c000000-0000-4000-8000-000000000001';
const CASH = '0c000000-0000-4000-8000-0000000000aa';

const wireLeg = (side: string, fields: object = {}) => ({
  account_id: CASH,
  side,
  amount: '1295.00',
  currency_code: 'KES',
  narrative: null,
  subledger_reference: null,
  functional_per_unit_rate: null,
  functional_amount: null,
  branch_id: null,
  ...fields,
});
const DOLLARS = {
  amount: '10.00',
  currency_code: 'USD',
  functional_per_unit_rate: '129.5',
  functional_amount: '1295.00',
};
const LEGS = [wireLeg('DEBIT'), wireLeg('CREDIT', DOLLARS)];
const preview = (fields: object = {}) => ({
  functional_currency: 'KES',
  selector_matches_facts_currency: true,
  legs: LEGS,
  problem: null,
  ...fields,
});
const FACT = { code: 'PAID', amount: '1295', currencyCode: 'KES', rate: '', positionReference: '' };
const form = (fields: Record<string, string> = {}) => {
  const formData = new FormData();
  const values = { idempotencyKey: KEY, facts: JSON.stringify([FACT]), mappingSetId: '' };
  for (const [name, value] of Object.entries({ ...values, ...fields })) formData.set(name, value);
  return formData;
};
const DRY = { eventCode: 'FX_SALE', productClass: '', postingDate: '2026-09-07' };
const refuse = (status: number, code: string) => {
  apiPost.mockRejectedValue(new BackendApiError(status, { code }));
};
type Loose = z.infer<z.ZodAny>;

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentContextProfile.mockResolvedValue({ kind: 'none' });
  service.ruleFunctionalCurrency.mockResolvedValue('KES');
  service.getRuleVersion.mockResolvedValue({
    id: VERSION,
    ruleId: RULE,
    number: 2,
    legs: [{ settlesAtCarrying: true }],
  } as Loose);
  service.getPostingRule.mockResolvedValue({ id: RULE, code: 'FX-SALE' } as Loose);
});

describe('previewVersionAction', () => {
  it('asks for the problem as an answer, and shows each value in both currencies', async () => {
    apiPost.mockResolvedValue(preview());
    const state = await previewVersionAction(VERSION, null, form({ mappingSetId: CASH }));
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/accounting/posting-rule-versions/${VERSION}/preview`,
      expect.objectContaining({ mode: 'REPORT_PROBLEM', mapping_set_id: CASH }),
      KEY,
    );
    expect(state).toMatchObject({
      ok: true,
      simulation: { problem: null, otherCurrency: false, settles: true, version: null },
    });
    if (!state.ok) throw new Error('expected an answer');
    expect(totalsOf(state.simulation.legs, 'KES')).toEqual({
      debits: '1295.00',
      credits: '1295.00',
    });
    // Without a view of the chart the accounts are not read.
    expect(service.ruleAccounts).not.toHaveBeenCalled();
    expect(state.simulation.legs[0]?.accountLabel).toBeNull();
  });

  it('puts the problem in words, and names an unknown one without its code', async () => {
    apiPost.mockResolvedValue(
      preview({ problem: { code: 'accounting.unbalanced_posting', detail: 'raw' } }),
    );
    const state = await previewVersionAction(VERSION, null, form());
    expect(state).toMatchObject({
      simulation: { problem: expect.stringMatching(/^Debits and credits aren't equal/) as string },
    });
    expect(problemText('accounting.brand_new')).toMatch(/no words for/);
    expect(problemText('accounting.brand_new')).not.toContain('brand_new');
    expect(problemText(null)).toBeNull();
  });

  it('names a refusal that comes as an error', async () => {
    refuse(422, 'accounting.mapping_role_missing');
    expect(await previewVersionAction(VERSION, null, form())).toMatchObject({
      ok: false,
      formError: expect.stringMatching(/has no account for one of the roles/) as string,
    });
  });

  it('says nothing was posted when the answer cannot be read', async () => {
    apiPost.mockResolvedValue({ unexpected: true });
    const state = await previewVersionAction(VERSION, null, form());
    expect(state.ok).toBe(false);
  });
});

describe('dryRunAction', () => {
  it('sends the event and the date, and names the version that answered', async () => {
    apiPost.mockResolvedValue({ posting_rule_version_id: VERSION, legs: LEGS, problem: null });
    const state = await dryRunAction(null, form(DRY));
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/accounting/posting-rules/dry-run',
      {
        event_code: 'FX_SALE',
        posting_date: '07-09-2026',
        mode: 'REPORT_PROBLEM',
        facts: [expect.objectContaining({ code: 'PAID', amount: '1295' })],
      },
      KEY,
    );
    expect(state).toMatchObject({
      simulation: {
        version: {
          label: 'FX-SALE, version 2',
          href: `/accounting/posting-rules/${RULE}/versions/${VERSION}`,
        },
      },
    });
  });

  it.each([
    [422, 'accounting.posting_rule_not_found', /No approved rule answers/],
    [409, 'accounting.posting_rule_ambiguous', /Two rules answer/],
  ])('explains %s %s', async (status, code, message) => {
    refuse(status, code);
    expect(await dryRunAction(null, form(DRY))).toMatchObject({
      ok: false,
      formError: expect.stringMatching(message) as string,
    });
  });

  it('needs a posting date', async () => {
    const state = await dryRunAction(null, form({ ...DRY, postingDate: '' }));
    expect(state).toMatchObject({ fieldErrors: { postingDate: 'Choose the posting date.' } });
    expect(apiPost).not.toHaveBeenCalled();
  });
});

describe('totalsOf', () => {
  it('gives no total while a leg has no value in the own currency', () => {
    const leg = {
      accountId: CASH,
      side: 'DEBIT',
      amount: '10.00',
      currencyCode: 'USD',
      narrative: null,
      reference: null,
      rate: null,
      functionalAmount: null,
    };
    expect(totalsOf([leg], 'KES')).toBeNull();
    expect(totalsOf([], 'KES')).toBeNull();
  });
});
