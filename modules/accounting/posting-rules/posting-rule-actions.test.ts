import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { ruleVersionSchema } from './posting-rule-contract';
import { blankLeg } from './version-form-schema';

const { apiGet, apiPatch, apiPost, redirect } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPatch: vi.fn(),
  apiPost: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));

vi.mock('next/navigation', () => ({
  redirect,
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
  },
}));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => Promise.resolve({ id: 'u' }),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet, apiPatch, apiPost }));

const actions = await import('./posting-rule-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const RULE = '0c000000-0000-4000-8000-000000000001';
const VERSION = '0c000000-0000-4000-8000-000000000002';
const CASH = '0c000000-0000-4000-8000-0000000000aa';
const RECORD = `/accounting/posting-rules/${RULE}/versions/${VERSION}`;
const API = `/api/v1/accounting/posting-rule-versions/${VERSION}`;
const version = { id: VERSION, ruleId: RULE };

const VERSION_WIRE = {
  id: VERSION,
  rule_id: RULE,
  version_number: 1,
  status: 'PENDING_APPROVAL',
  effective_from: '01-10-2026',
  effective_to: null,
  description: null,
  status_reason: null,
  row_version: 3,
  legs: [],
};
const LEGS = [
  { ...blankLeg('DEBIT'), accountId: CASH, amountSource: 'PAID' },
  { ...blankLeg('CREDIT'), target: 'ROLE', accountRole: 'CASH', amountSource: 'PAID' },
];
const LEGS_BODY = [
  {
    side: 'DEBIT',
    account_id: CASH,
    amount_source: 'PAID',
    amount_percentage: '100',
    is_residual: false,
    settles_at_carrying: false,
    narrative: null,
  },
  {
    side: 'CREDIT',
    account_role: 'CASH',
    amount_source: 'PAID',
    amount_percentage: '100',
    is_residual: false,
    settles_at_carrying: false,
    narrative: null,
  },
];
const DRAFT = { effectiveFrom: '2026-10-01', description: '', legs: JSON.stringify(LEGS) };
const FACTS = JSON.stringify([
  { code: 'PAID', amount: '10', currencyCode: 'USD', rate: '129.5', positionReference: '' },
]);

const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ idempotencyKey: KEY, ...fields })) {
    data.set(name, value);
  }
  return data;
};
const refuse = (status: number, code: string) =>
  new BackendApiError(status, { code: `accounting.${code}` });

beforeEach(() => {
  vi.clearAllMocks();
  apiGet.mockResolvedValue(ruleVersionSchema.parse(VERSION_WIRE));
  apiPost.mockResolvedValue({});
  apiPatch.mockResolvedValue({});
});

describe('createPostingRuleAction', () => {
  const fields = {
    code: 'DEP',
    name: 'Deposit',
    description: '',
    eventCode: 'DEPOSIT',
    productClass: '',
    currencyCode: 'KES',
  };

  it('posts the selector and opens the new rule', async () => {
    apiPost.mockResolvedValue({
      id: RULE,
      code: 'DEP',
      name: 'Deposit',
      description: null,
      selector: { event_code: 'DEPOSIT', product_class: null, currency_code: 'KES' },
      row_version: 0,
    });
    await expect(actions.createPostingRuleAction(null, form(fields))).rejects.toThrow(
      `NEXT_REDIRECT:/accounting/posting-rules/${RULE}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      '/api/v1/accounting/posting-rules',
      {
        code: 'DEP',
        name: 'Deposit',
        description: null,
        selector: { event_code: 'DEPOSIT', product_class: null, currency_code: 'KES' },
      },
      KEY,
    );
  });

  it('says that a duplicate may be the code or the event', async () => {
    apiPost.mockRejectedValue(refuse(409, 'posting_rule_duplicate'));
    expect(await actions.createPostingRuleAction(null, form(fields))).toMatchObject({
      ok: false,
      formError: expect.stringContaining('answers the same event') as string,
    });
  });
});

describe('saving a version', () => {
  it('creates it with a wire date and its legs, then opens it', async () => {
    apiPost.mockResolvedValue(VERSION_WIRE);
    await expect(actions.createRuleVersionAction(RULE, null, form(DRAFT))).rejects.toThrow(
      `NEXT_REDIRECT:${RECORD}`,
    );
    expect(apiPost).toHaveBeenCalledWith(
      `/api/v1/accounting/posting-rules/${RULE}/versions`,
      { effective_from: '01-10-2026', description: null, legs: LEGS_BODY },
      KEY,
    );
  });

  it('amends with the version the form was opened with', async () => {
    await expect(
      actions.amendRuleVersionAction(version, null, form({ ...DRAFT, rowVersion: '4' })),
    ).rejects.toThrow(`NEXT_REDIRECT:${RECORD}`);
    expect(apiPatch).toHaveBeenCalledWith(
      API,
      { row_version: 4, effective_from: '01-10-2026', description: null, legs: LEGS_BODY },
      KEY,
    );
  });

  it('refuses no legs and text that is not JSON before any call', async () => {
    for (const legs of ['[]', 'nope']) {
      const result = await actions.createRuleVersionAction(RULE, null, form({ ...DRAFT, legs }));
      expect(result.ok, legs).toBe(false);
    }
    expect(apiPost).not.toHaveBeenCalled();
  });

  it.each([
    ['posting_rule_not_the_maker', 403, /Only the person who created/],
    ['posting_rule_version_stale', 409, /changed since you opened it/],
    ['posting_rule_version_not_editable', 409, /no longer a draft/],
    ['account_not_postable', 422, /must be active and postable/],
    ['retained_earnings_account_restricted', 422, /retained earnings account/],
    ['statutory_reserve_account_restricted', 422, /statutory reserve account/],
  ])('names %s', async (code, status, message) => {
    apiPatch.mockRejectedValue(refuse(status, code));
    expect(
      await actions.amendRuleVersionAction(version, null, form({ ...DRAFT, rowVersion: '4' })),
    ).toMatchObject({ ok: false, formError: expect.stringMatching(message) as string });
  });
});

describe('submitRuleVersionAction', () => {
  it('sends the samples, a foreign one with its rate, and a chosen mapping set', async () => {
    await expect(
      actions.submitRuleVersionAction(version, null, form({ facts: FACTS, mappingSetId: CASH })),
    ).rejects.toThrow(`NEXT_REDIRECT:${RECORD}`);
    expect(apiPost).toHaveBeenCalledWith(
      `${API}/submit`,
      {
        preview_facts: [
          {
            code: 'PAID',
            amount: '10',
            currency_code: 'USD',
            position_reference: null,
            functional_per_unit_rate: '129.5',
          },
        ],
        mapping_set_id: CASH,
      },
      KEY,
    );
  });

  it('names an unbalanced sample', async () => {
    apiPost.mockRejectedValue(refuse(422, 'unbalanced_posting'));
    expect(
      await actions.submitRuleVersionAction(version, null, form({ facts: FACTS })),
    ).toMatchObject({ formError: expect.stringMatching(/aren't equal/) as string });
  });
});

describe('deciding a version', () => {
  it('approves the version that was shown, with or without a reason', async () => {
    const shown = form({ rowVersion: '3', reason: '' });
    expect(await actions.approveRuleVersionAction(VERSION, null, shown)).toMatchObject({
      ok: true,
    });
    expect(apiPost).toHaveBeenCalledWith(`${API}/approve`, {}, KEY);
  });

  it('stops an approval when the version changed after the page loaded', async () => {
    const shown = form({ rowVersion: '2', reason: '' });
    expect(await actions.approveRuleVersionAction(VERSION, null, shown)).toMatchObject({
      formError: expect.stringMatching(/changed since you opened it/) as string,
    });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('lets a retry of a landed approval replay', async () => {
    apiGet.mockResolvedValue(
      ruleVersionSchema.parse({ ...VERSION_WIRE, status: 'ACTIVE', row_version: 4 }),
    );
    const shown = form({ rowVersion: '3', reason: '' });
    expect(await actions.approveRuleVersionAction(VERSION, null, shown)).toMatchObject({
      ok: true,
    });
  });

  it.each([
    ['posting_rule_self_approval', /someone else must approve/],
    ['posting_rule_window_invalid', /start date can't be approved/],
    ['posting_rule_selector_overlap', /Another rule already answers/],
    ['mapping_set_shape_conflict', /approved mapping set gives these roles/],
  ])('names the approval refusal %s', async (code, message) => {
    apiPost.mockRejectedValue(refuse(409, code));
    const shown = form({ rowVersion: '3', reason: '' });
    expect(await actions.approveRuleVersionAction(VERSION, null, shown)).toMatchObject({
      formError: expect.stringMatching(message) as string,
    });
  });

  it('returns and cancels with a reason, through those two verbs only', async () => {
    const data = () => form({ rowVersion: '3', reason: 'Wrong account' });
    await actions.rejectOrCancelRuleVersionAction(VERSION, 'cancel', null, data());
    await actions.rejectOrCancelRuleVersionAction(VERSION, 'reject', null, data());
    await actions.rejectOrCancelRuleVersionAction(VERSION, 'approve' as 'reject', null, data());
    expect(apiPost.mock.calls.map(([path]) => String(path).split('/').at(-1))).toEqual([
      'cancel',
      'reject',
      'reject',
    ]);
    const blank = form({ rowVersion: '3', reason: ' ' });
    expect(
      await actions.rejectOrCancelRuleVersionAction(VERSION, 'cancel', null, blank),
    ).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(String) as string } });
  });

  it('retires with a last day, and puts a refused day on its field', async () => {
    const data = () =>
      form({ rowVersion: '3', reason: 'No longer used', effectiveTo: '2026-12-31' });
    await actions.retireRuleVersionAction(VERSION, null, data());
    expect(apiPost).toHaveBeenCalledWith(
      `${API}/retire`,
      { reason: 'No longer used', effective_to: '31-12-2026' },
      KEY,
    );
    apiPost.mockRejectedValue(refuse(422, 'posting_rule_window_invalid'));
    expect(await actions.retireRuleVersionAction(VERSION, null, data())).toMatchObject({
      fieldErrors: { effectiveTo: expect.stringMatching(/Choose a day on or after/) as string },
    });
  });
});
