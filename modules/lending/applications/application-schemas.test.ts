import { describe, expect, it } from 'vitest';
import { applicationFixture, financesFixture } from './application-fixtures';
import {
  applicationAnswers,
  applicationFormSchema,
  draftValues,
  newApplication,
  type ApplicationFormValues,
} from './application-schemas';

const PRODUCT = '63000000-0000-4000-8000-000000000001';
const bounds = {
  currencyCode: 'KES',
  rules: { amountMin: '5000', amountMax: '300000', instalmentsMin: 3, instalmentsMax: 36 },
};
const filled = (change: Partial<ApplicationFormValues> = {}): ApplicationFormValues => ({
  ...newApplication(PRODUCT),
  ...{ amount: '50000', instalments: '12' },
  ...change,
});
const problems = (values: ApplicationFormValues, bounded = true) => {
  const read = applicationFormSchema(bounded ? () => bounds : undefined).safeParse(values);
  return read.success ? [] : read.error.issues.map(({ path }) => path.join('.'));
};

describe('the application form', () => {
  it('needs only the loan itself', () => {
    expect(problems(filled())).toEqual([]);
    expect(problems(newApplication(''))).toEqual(['productId', 'amount', 'instalments']);
  });

  it.each([
    [{ amount: '4999.99' }, ['amount']],
    [{ amount: '300000' }, []],
    [{ amount: '300000.01' }, ['amount']],
    [{ amount: '10.005' }, ['amount']],
    [{ instalments: '2' }, ['instalments']],
    [{ instalments: '37' }, ['instalments']],
    [{ instalments: '12.5' }, ['instalments']],
    [{ income: '1,000' }, ['income']],
    [{ dependants: '-1' }, ['dependants']],
    [{ owesOthers: 'yes' as const }, ['owesOthers']],
  ])('judges %j', (change, expected) => {
    expect(problems(filled(change))).toEqual(expected);
  });

  it('leaves the product’s own limits to the platform where it can’t tell them', () => {
    expect(problems(filled({ amount: '9000000', instalments: '400' }), false)).toEqual([]);
    expect(problems(filled({ instalments: '3651' }), false)).toEqual(['instalments']);
  });
});

describe('what the platform is told', () => {
  const answers = (change: Partial<ApplicationFormValues>, withFinances = true) =>
    applicationAnswers(applicationFormSchema().parse(filled(change)), withFinances);

  it('says nothing where nothing was stated', () => {
    expect(answers({})).toEqual({
      ...{ amount: '50000', instalments: 12, purpose: null, economic_sector: null },
      ...{ insider_declared: null, credit_consent: null },
      finances: {
        ...{ marital_status: null, dependants: null, monthly_income: null },
        ...{ monthly_deductions: null, monthly_expenses: null, assets_value: null },
        other_loans: null,
      },
    });
  });

  it('tells no other loans from not asked, and drops what was listed before No', () => {
    const otherLoans = [{ lender: 'A bank', outstanding: '1', monthlyInstalment: '1' }];
    expect(answers({ owesOthers: 'no', otherLoans }).finances?.other_loans).toEqual([]);
    expect(answers({ owesOthers: 'yes', otherLoans }).finances?.other_loans).toEqual([
      { lender: 'A bank', outstanding: '1', monthly_instalment: '1' },
    ]);
  });

  it('leaves the finances out when only the loan is saved', () => {
    expect(answers({ insider: 'no', consent: true }, false)).toEqual({
      ...{ amount: '50000', instalments: 12, purpose: null, economic_sector: null },
      ...{ insider_declared: false, credit_consent: true },
    });
  });

  it('sends a draft back as it was read', () => {
    const values = applicationFormSchema().parse(
      draftValues(applicationFixture(), financesFixture()),
    );
    expect(applicationAnswers(values, true)).toMatchObject({
      ...{ amount: '50000.00', insider_declared: false, credit_consent: true },
      finances: { monthly_income: '78000.00', monthly_expenses: null, dependants: 3 },
    });
    expect(draftValues(applicationFixture(), null).owesOthers).toBe('');
    expect(draftValues(applicationFixture(), financesFixture({ otherLoans: [] })).owesOthers).toBe(
      'no',
    );
  });
});
