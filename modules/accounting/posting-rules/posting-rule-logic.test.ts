import { describe, expect, it } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';
import { factsFormSchema, factsJsonSchema, factValue } from './facts-schema';
import { canHoldLeg, type LegAccount } from './leg-accounts';
import { isShare, legShapeProblems, type ShapeLeg } from './leg-shape';
import type { RuleLeg } from './posting-rule-contract';
import { ruleVersionSchema } from './posting-rule-contract';
import { parsePostingRulesQuery } from './posting-rule-query';
import { versionActions } from './posting-rule-rules';
import { ruleFormSchema } from './rule-form-schema';
import { factPrompts } from './sample-facts';
import {
  blankLeg,
  formValuesFromVersion,
  legsBody,
  versionFormSchema,
  type LegFormValues,
} from './version-form-schema';
import { startDateProblem, windowLabel, windowState } from './version-window';

const ACCOUNT = '0c000000-0000-4000-8000-0000000000aa';

const shape = (
  side: 'DEBIT' | 'CREDIT',
  percentage = '100',
  more: Partial<ShapeLeg> = {},
): ShapeLeg => ({
  side,
  amountSource: 'PRINCIPAL',
  percentage,
  isResidual: false,
  isRounding: false,
  ...more,
});

describe('legShapeProblems', () => {
  it.each<[string, ShapeLeg[], RegExp]>([
    ['one side only', [shape('DEBIT')], /no credit leg/],
    ['no legs but rounding', [shape('DEBIT', '100', { isRounding: true })], /no debit or credit/],
    [
      'a split with nothing to take the rest',
      [shape('DEBIT'), shape('CREDIT', '50'), shape('CREDIT', '50')],
      /split over 2 credit legs/,
    ],
    [
      'shares over 100',
      [shape('DEBIT'), shape('CREDIT', '60'), shape('CREDIT', '40.000001')],
      /more than 100%/,
    ],
    [
      'nothing left for the rest',
      [shape('DEBIT'), shape('CREDIT', '100'), shape('CREDIT', '100', { isResidual: true })],
      /nothing is left/,
    ],
    ['sides that can never be equal', [shape('DEBIT', '40'), shape('CREDIT')], /never be equal/],
  ])('names %s', (_case, legs, message) => {
    expect(legShapeProblems(legs).join(' ')).toMatch(message);
  });

  it('accepts a split with a residual, and two amounts that offset each other', () => {
    expect(
      legShapeProblems([
        shape('DEBIT'),
        shape('CREDIT', '2.5'),
        shape('CREDIT', '100', { isResidual: true }),
      ]),
    ).toEqual([]);
    expect(
      legShapeProblems([shape('DEBIT'), shape('CREDIT', '100', { amountSource: 'SOLD' })]),
    ).toEqual([]);
  });

  it('takes a share above 0 and up to 100 only', () => {
    expect(['0.000001', '100', '99.5'].every(isShare)).toBe(true);
    expect(['0', '0.0', '100.1', '1.1234567', '', '-1', '1e2'].some(isShare)).toBe(false);
  });
});

describe('version windows', () => {
  const version = (status: string, effectiveFrom: string, effectiveTo: string | null = null) => ({
    status,
    effectiveFrom,
    effectiveTo,
  });
  const TODAY = '07-09-2026';

  it.each([
    [version('DRAFT', '01-01-2026'), 'none', 'Not in force'],
    [version('ACTIVE', '07-09-2026'), 'current', 'In force'],
    [version('ACTIVE', '08-09-2026'), 'future', /^Starts on 8 Sept? 2026$/],
    // A replaced or retired version still answers for its own days, the last one included.
    [version('SUPERSEDED', '01-01-2026', TODAY), 'current', /^In force until 7 Sept? 2026$/],
    [version('RETIRED', '01-01-2026', '06-09-2026'), 'past', /^Ended on 6 Sept? 2026$/],
  ])('%o is %s', (item, state, label) => {
    expect(windowState(item, TODAY)).toBe(state);
    expect(windowLabel(item, TODAY)).toMatch(label);
  });

  it('shows the dates when the business date is unknown', () => {
    expect(windowState(version('ACTIVE', '01-01-2026'), null)).toBe('unknown');
    expect(windowLabel(version('ACTIVE', '01-01-2026'), null)).toBe('From 1 Jan 2026');
  });

  it('warns of a start date the platform would refuse, and only against an open head', () => {
    const head = version('ACTIVE', '01-07-2026');
    const pending = (from: string) => version('PENDING_APPROVAL', from);
    expect(startDateProblem(pending('01-07-2026'), [head], TODAY)).toMatch(/must start later/);
    expect(startDateProblem(pending(TODAY), [head], TODAY)).toMatch(/not after the business date/);
    expect(startDateProblem(pending('08-09-2026'), [head], TODAY)).toBeNull();
    expect(startDateProblem(pending('01-01-2026'), [], TODAY)).toBeNull();
  });
});

const amount = (more: Partial<LegFormValues> = {}): LegFormValues => ({
  ...blankLeg('DEBIT'),
  accountId: ACCOUNT,
  amountSource: 'PRINCIPAL',
  ...more,
});
const problemsOf = (legs: LegFormValues[]) => {
  const parsed = versionFormSchema.safeParse({
    effectiveFrom: '2026-10-01',
    description: '',
    legs,
  });
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
};

describe('the version form', () => {
  it('names the field each leg is missing, by its kind', () => {
    expect(problemsOf([blankLeg('DEBIT')])).toEqual(['legs.0.accountId', 'legs.0.amountSource']);
    expect(problemsOf([amount({ target: 'ROLE' })])).toEqual(['legs.0.accountRole']);
    expect(problemsOf([amount({ percentage: '0' })])).toEqual(['legs.0.percentage']);
    expect(problemsOf([amount({ percentage: '', isResidual: true })])).toEqual([]);
    expect(problemsOf([amount({ kind: 'ROUNDING', amountSource: '', percentage: '' })])).toEqual(
      [],
    );
  });

  it('refuses a second rounding leg and a second leg that takes the rest of one amount', () => {
    const rounding = amount({ kind: 'ROUNDING' });
    const rest = amount({ isResidual: true });
    expect(problemsOf([rounding, rounding])).toEqual(['legs.1.kind']);
    expect(problemsOf([rest, rest])).toEqual(['legs.1.isResidual']);
    expect(problemsOf([rest, { ...rest, side: 'CREDIT' }])).toEqual([]);
  });

  it('sends a rounding leg with its account and narrative only', () => {
    expect(
      legsBody([
        amount({ kind: 'ROUNDING', settlesAtCarrying: true, narrative: 'Rounding' }),
        amount({ target: 'ROLE', accountRole: 'CASH', isResidual: true }),
      ]),
    ).toEqual([
      { rounding: true, account_id: ACCOUNT, narrative: 'Rounding' },
      {
        side: 'DEBIT',
        account_role: 'CASH',
        amount_source: 'PRINCIPAL',
        is_residual: true,
        settles_at_carrying: false,
        narrative: null,
      },
    ]);
  });

  it('reads a stored version back into the form', () => {
    const wire = {
      id: ACCOUNT,
      rule_id: ACCOUNT,
      version_number: 1,
      status: 'DRAFT',
      effective_from: '01-10-2026',
      effective_to: null,
      description: null,
      status_reason: null,
      row_version: 0,
      legs: [
        {
          leg_number: 1,
          side: null,
          account_resolution: 'FIXED_ACCOUNT',
          account_id: ACCOUNT,
          account_role: null,
          amount_source: null,
          amount_percentage: '100',
          is_residual: false,
          is_rounding: true,
          settles_at_carrying: false,
          narrative: null,
        },
      ],
    };
    const values = formValuesFromVersion(ruleVersionSchema.parse(wire));
    expect(values.effectiveFrom).toBe('2026-10-01');
    expect(values.legs[0]).toMatchObject({ kind: 'ROUNDING', accountId: ACCOUNT });
  });
});

describe('sample amounts', () => {
  const fact = (more: object = {}) => ({
    code: 'PRINCIPAL',
    amount: '1000.00',
    currencyCode: 'KES',
    rate: '',
    positionReference: '',
    ...more,
  });
  const fields = (own: string | null, value: object) => {
    const parsed = factsFormSchema(own).safeParse({ mappingSetId: '', facts: [value] });
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
  };

  it('needs a positive amount, a currency, and a rate for a foreign one', () => {
    expect(fields('KES', fact())).toEqual([]);
    expect(fields('KES', fact({ amount: '0' }))).toEqual(['facts.0.amount']);
    expect(fields('KES', fact({ amount: '1.005' }))).toEqual(['facts.0.amount']);
    expect(fields('KES', fact({ currencyCode: 'US' }))).toContain('facts.0.currencyCode');
    expect(fields('KES', fact({ currencyCode: 'USD' }))).toEqual(['facts.0.rate']);
    expect(fields(null, fact({ currencyCode: 'USD' }))).toEqual([]);
    expect(fields('KES', fact({ currencyCode: 'USD', rate: '129.5' }))).toEqual([]);
    // The rate field is hidden for the own currency, so what was typed in it can't block the form.
    expect(fields('KES', fact({ rate: '0' }))).toEqual([]);
    expect(fields(null, fact({ rate: '0' }))).toEqual(['facts.0.rate']);
  });

  it('sends blanks as null and shows what a foreign amount is worth', () => {
    expect(factsJsonSchema.parse(JSON.stringify([fact()]))).toEqual([
      {
        code: 'PRINCIPAL',
        amount: '1000.00',
        currency_code: 'KES',
        position_reference: null,
        functional_per_unit_rate: null,
      },
    ]);
    const dollars = fact({ amount: '10.01', currencyCode: 'USD', rate: '129.55' });
    expect(factValue(dollars, 'KES')).toBe('1296.80');
    expect(factValue({ ...dollars, rate: 'x' }, 'KES')).toBe('');
  });

  it("asks once for each amount, in its account's currency, else the fallback", () => {
    const leg = (more: Partial<RuleLeg>): RuleLeg => ({
      number: 1,
      side: 'DEBIT',
      accountId: ACCOUNT,
      accountRole: null,
      amountSource: 'SOLD',
      percentage: '100',
      isResidual: false,
      isRounding: false,
      settlesAtCarrying: false,
      narrative: null,
      ...more,
    });
    expect(
      factPrompts(
        [
          leg({}),
          leg({ side: 'CREDIT' }),
          leg({ accountId: null, accountRole: 'CASH', amountSource: 'PAID' }),
          leg({ side: null, amountSource: null, isRounding: true }),
        ],
        new Map([[ACCOUNT, { currencyCode: 'USD', isControlAccount: true }]]),
        'KES',
      ),
    ).toEqual([
      { code: 'SOLD', currencyCode: 'USD', needsReference: true },
      { code: 'PAID', currencyCode: 'KES', needsReference: false },
    ]);
  });
});

describe('permissions, filters and rule fields', () => {
  const holder = (...codes: string[]) =>
    permissionHolder({ permissions: codes, permission_scopes: permissionScopes(codes) });

  it('offers the actions a status and the codes allow', () => {
    const maker = holder('posting_rule.view', 'posting_rule.update', 'posting_rule.submit');
    const checker = holder('posting_rule.view', 'posting_rule.approve');
    expect(versionActions(maker, 'DRAFT')).toEqual(['edit', 'submit', 'cancel']);
    expect(versionActions(maker, 'PENDING_APPROVAL')).toEqual([]);
    expect(versionActions(checker, 'DRAFT')).toEqual(['cancel']);
    expect(versionActions(checker, 'PENDING_APPROVAL')).toEqual(['approve', 'reject']);
    expect(versionActions(checker, 'ACTIVE')).toEqual(['retire']);
    expect(versionActions(checker, 'SUPERSEDED')).toEqual([]);
    // The platform needs the view beside the code (ADR 0030).
    expect(versionActions(holder('posting_rule.approve'), 'ACTIVE')).toEqual([]);
  });

  it('raises a typed event code and drops one that cannot be a code', () => {
    const parse = (query: string) => parsePostingRulesQuery(new URLSearchParams(query));
    expect(parse('event_code=savings_deposit')).toMatchObject({
      eventCode: 'SAVINGS_DEPOSIT',
      eventCodeInvalid: false,
    });
    expect(parse('event_code=9 lives')).toMatchObject({ eventCode: null, eventCodeInvalid: true });
    expect(parse('')).toMatchObject({ cursor: null, eventCode: null, eventCodeInvalid: false });
  });

  it("uses the platform's patterns for a rule", () => {
    const rule = {
      code: 'DEP-1',
      name: 'Deposit',
      description: '',
      eventCode: 'DEPOSIT',
      productClass: '',
      currencyCode: '',
    };
    expect(ruleFormSchema.safeParse(rule).success).toBe(true);
    for (const bad of [
      { code: 'A B' },
      { name: ' ' },
      { eventCode: 'deposit' },
      { productClass: '1A' },
      { currencyCode: 'KE' },
    ]) {
      expect(ruleFormSchema.safeParse({ ...rule, ...bad }).success, JSON.stringify(bad)).toBe(
        false,
      );
    }
  });

  it('keeps reserved accounts out of the legs, and the rounding leg on its own account', () => {
    const account = (more: Partial<LegAccount> = {}): LegAccount => ({
      id: ACCOUNT,
      code: '1',
      name: 'A',
      currencyCode: 'KES',
      isMonetary: true,
      isControlAccount: false,
      designation: null,
      usable: true,
      ...more,
    });
    expect(canHoldLeg(account(), 'AMOUNT')).toBe(true);
    expect(canHoldLeg(account({ usable: false }), 'AMOUNT')).toBe(false);
    expect(canHoldLeg(account({ designation: 'FX_REALISED' }), 'AMOUNT')).toBe(false);
    expect(canHoldLeg(account({ designation: 'RETAINED_EARNINGS' }), 'AMOUNT')).toBe(false);
    expect(canHoldLeg(account({ designation: 'STATUTORY_RESERVE' }), 'AMOUNT')).toBe(false);
    expect(canHoldLeg(account(), 'ROUNDING')).toBe(false);
    expect(canHoldLeg(account({ designation: 'FX_ROUNDING' }), 'ROUNDING')).toBe(true);
  });
});
