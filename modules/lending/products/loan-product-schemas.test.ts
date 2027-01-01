import { describe, expect, it } from 'vitest';
import { loanVersionSchema } from './loan-product-contract';
import { ID, versionFixture } from './loan-product-fixtures';
import {
  chargeFormSchema,
  NEW_CHARGE,
  productFormSchema,
  rulesBody,
  rulesDefaults,
  rulesFormSchema,
  type ChargeFormValues,
  type RulesFormValues,
} from './loan-product-schemas';

const OFFERED = { mappingSets: [ID], policies: [ID] };
const filled = (over: Partial<RulesFormValues> = {}): RulesFormValues => ({
  ...rulesDefaults(versionFixture(), OFFERED),
  effectiveFrom: '2027-01-01',
  ...over,
});
const problems = (over: Partial<RulesFormValues>, currency = 'KES') => {
  const parsed = rulesFormSchema(currency).safeParse(filled(over));
  return parsed.success ? [] : parsed.error.issues.map(({ path }) => path.join('.'));
};

describe('rulesFormSchema', () => {
  it('takes what the approved version says', () => {
    expect(problems({})).toEqual([]);
  });

  it.each<[Partial<RulesFormValues>, string]>([
    [{ effectiveFrom: '' }, 'effectiveFrom'],
    [{ amountMin: '0' }, 'amountMin'],
    [{ amountMin: '1,000' }, 'amountMin'],
    [{ amountMax: '4999.99' }, 'amountMax'],
    [{ annualRate: '200.01' }, 'annualRate'],
    [{ lateInterest: '' }, 'lateInterest'],
    [{ roundingStep: '5001' }, 'roundingStep'],
    [{ instalmentsMin: '0' }, 'instalmentsMin'],
    [{ instalmentsMax: '2' }, 'instalmentsMax'],
    [{ instalmentsMax: '521' }, 'instalmentsMax'],
    [{ dueDay: '32' }, 'dueDay'],
    [{ firstInstalmentDays: '93' }, 'firstInstalmentDays'],
    [{ principalGrace: '3' }, 'principalGrace'],
    [{ principalGrace: '1', interestGrace: '2' }, 'interestGrace'],
    [{ depositMultiple: '0' }, 'depositMultiple'],
    [{ netPayPercent: '101' }, 'netPayPercent'],
    [{ tenureMonths: '6.5' }, 'tenureMonths'],
    [{ existingLoans: '21' }, 'existingLoans'],
    [{ depositsCover: '100.5' }, 'depositsCover'],
    [{ allocationOrder: 'FEE,FEE,INTEREST,PRINCIPAL' }, 'allocationOrder'],
    [{ penaltyValue: '' }, 'penaltyValue'],
    [{ penaltyBase: '' }, 'penaltyBase'],
    [{ penaltyGraceDays: '366' }, 'penaltyGraceDays'],
    [{ offerDays: '0' }, 'offerDays'],
    [{ policyId: '' }, 'policyId'],
    [{ mappingSetId: '' }, 'mappingSetId'],
    [{ authorityReference: 'x'.repeat(201) }, 'authorityReference'],
  ])('stops %j at its own field', (over, field) => {
    expect(problems(over)).toEqual([field]);
  });

  it('takes interest of nothing, and no decimals the currency lacks', () => {
    expect(problems({ annualRate: '0' })).toEqual([]);
    expect(problems({ amountMin: '5000.5' }, 'UGX')).toEqual(['amountMin']);
  });

  it('asks nothing that the chosen interest or penalty leaves out', () => {
    expect(problems({ method: 'FLAT', lateInterest: '' })).toEqual([]);
    expect(problems({ method: 'BULLET', principalGrace: '99' })).toEqual([]);
    expect(problems({ frequency: 'WEEKLY', dueDay: '99' })).toEqual([]);
    expect(problems({ penaltyBasis: '', penaltyValue: '' })).toEqual([]);
  });
});

describe('rulesBody', () => {
  it('sends an unchanged version as it was read', () => {
    const body = rulesBody(filled({ effectiveFrom: '2026-01-01' }));
    const version = versionFixture();
    const read = loanVersionSchema.parse({
      id: ID,
      loan_product_id: ID,
      version_number: 1,
      currency_code: 'KES',
      effective_to: null,
      terms: {
        ...JSON.parse(JSON.stringify(body)),
        authority_approval_reference: null,
        charges: body.charges.map((charge) => ({
          ...charge,
          minimum: charge.minimum ?? null,
          maximum: charge.maximum ?? null,
        })),
      },
      decision: {
        status: 'APPROVED',
        proposed_by: ID,
        proposed_at: '2026-07-02T09:00:00Z',
        decided_by: null,
        decided_at: null,
        decision_reason: null,
      },
    });
    // The form drops the zeros the platform adds, and nothing else.
    const withoutZeros = (value: unknown) =>
      JSON.parse(JSON.stringify(value).replaceAll('.00"', '"')) as unknown;
    expect(read).toEqual(withoutZeros(version));
  });

  it('leaves out what does not go with the interest or the frequency', () => {
    const flat = rulesBody(filled({ method: 'FLAT', frequency: 'WEEKLY', dueDay: '5' }));
    expect(flat.interest.late_interest).toBe('AS_SCHEDULED');
    expect(flat.repayment.due_day).toBeUndefined();
    const bullet = rulesBody(filled({ method: 'BULLET', principalGrace: '2', interestGrace: '1' }));
    expect(bullet.repayment).toMatchObject({ principal_grace: 0, interest_grace: 0 });
    expect(rulesBody(filled({ penaltyBasis: '' })).penalty).toBeUndefined();
    const fixed = rulesBody(filled({ penaltyBasis: 'FLAT', penaltyValue: '500' }));
    expect(fixed.penalty?.base).toBeUndefined();
  });

  it('keeps the order of the steps, and adds a new one last', () => {
    const route = (over: Partial<RulesFormValues>) => rulesBody(filled(over)).appraisal.route;
    const stepOrder = 'EMPLOYER_CONFIRMATION,APPRAISAL';
    expect(route({ stepOrder, employerConfirms: true, guarantorsCover: '50' })).toEqual([
      'EMPLOYER_CONFIRMATION',
      'APPRAISAL',
      'SECURITY_CONFIRMATION',
    ]);
    expect(route({ stepOrder, employerConfirms: false })).toEqual(['APPRAISAL']);
  });

  it('adds the step that confirms guarantors or property, and never one without security', () => {
    const confirmed = (over: Partial<RulesFormValues>) =>
      rulesBody(filled(over)).appraisal.route.includes('SECURITY_CONFIRMATION');
    expect(confirmed({ guarantorsCover: '100' })).toBe(true);
    expect(confirmed({ propertyCover: '100' })).toBe(true);
    expect(confirmed({})).toBe(false);
    expect(confirmed({ securityChecked: true })).toBe(true);
    expect(confirmed({ depositsCover: '', securityChecked: true })).toBe(false);
  });
});

describe('rulesDefaults', () => {
  it('keeps a mapping set or approval rules only while they are on offer', () => {
    const gone = rulesDefaults(versionFixture(), { mappingSets: [], policies: [] });
    expect(gone).toMatchObject({ mappingSetId: '', policyId: '', effectiveFrom: '' });
  });
});

describe('chargeFormSchema', () => {
  const wrong = (over: Partial<ChargeFormValues>, taken: string[] = []) => {
    const parsed = chargeFormSchema('KES', taken).safeParse({
      ...NEW_CHARGE,
      name: 'Processing fee',
      code: 'processing',
      value: '1',
      ...over,
    });
    return parsed.success ? [] : parsed.error.issues.map(({ path }) => path.join('.'));
  };

  it('takes a percentage, with or without its limits', () => {
    expect(wrong({})).toEqual([]);
    expect(wrong({ minimum: '200', maximum: '200' })).toEqual([]);
  });

  it.each<[Partial<ChargeFormValues>, string]>([
    [{ name: '' }, 'name'],
    [{ code: '1ST' }, 'code'],
    [{ value: '101' }, 'value'],
    [{ minimum: '500', maximum: '200' }, 'maximum'],
    [{ basis: 'FLAT', value: '0' }, 'value'],
    [{ role: 'INSURANCE_PAYABLE', timing: 'AT_PAYOFF' }, 'timing'],
  ])('stops %j', (over, field) => {
    expect(wrong(over)).toEqual([field]);
  });

  it('refuses a code another charge has, whatever its case', () => {
    expect(wrong({}, ['PROCESSING'])).toEqual(['code']);
  });
});

describe('productFormSchema', () => {
  it('writes the code in capitals', () => {
    expect(productFormSchema.parse({ name: ' Normal loan ', code: 'normal' })).toEqual({
      name: 'Normal loan',
      code: 'NORMAL',
    });
    expect(productFormSchema.safeParse({ name: '', code: 'a b' }).success).toBe(false);
  });
});
