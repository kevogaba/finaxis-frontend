import { z } from 'zod';
import {
  compareAmounts,
  currencyFractionDigits,
  fractionDigitsOf,
  isPositiveAmount,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  BASES,
  CHARGE_ROLES,
  COMPONENTS,
  DAY_COUNTS,
  FREQUENCIES,
  LATE_INTERESTS,
  METHODS,
  PENALTY_BASES,
  PREPAYMENTS,
  TIMINGS,
  type Charge,
  type Component,
  type LoanRules,
  type LoanVersion,
  type RouteStage,
  type RuleType,
  type SecurityKind,
} from './loan-product-contract';

/** The forms' rules, read by the form and by its Server Action (platform `LoanTermsRules`). */

export const CODE_MAX = 20;
export const NAME_MAX = 200;
export const CHARGES_MAX = 20;
const INSTALMENTS_MAX = 520;

export const nameField = (empty: string) =>
  z.string().trim().min(1, empty).max(NAME_MAX, `Keep the name to ${NAME_MAX} characters.`);
export const codeField = (empty: string) =>
  z
    .string()
    .transform((value) => value.trim().toUpperCase())
    .pipe(
      z
        .string()
        .min(1, { error: empty, abort: true })
        .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
        .regex(/^[A-Z][A-Z0-9_]*$/, 'Start with a letter, then use letters, digits and _ only.'),
    );

export const productFormSchema = z.object({
  name: nameField("Enter the product's name."),
  code: codeField("Enter the product's code."),
});
export type ProductFormValues = z.input<typeof productFormSchema>;

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const WHOLE = /^\d{1,4}$/;
const decimals = (value: string) => fractionDigitsOf(trimTrailingZeros(value));
const isOneOf = (values: readonly string[], value: string) => values.includes(value);

/** An amount of the currency above zero. */
export function amountProblem(value: string, currencyCode: string): string | null {
  if (!AMOUNT.test(value) || !isPositiveAmount(value)) {
    return 'Enter an amount above zero, such as 1000.';
  }
  const digits = currencyFractionDigits(currencyCode);
  if (decimals(value) <= digits) return null;
  return digits === 0
    ? `${currencyCode} has no decimals. Enter a whole amount.`
    : `Use at most ${digits} decimals for ${currencyCode}.`;
}

/** A number above zero, up to `most`. */
function shareProblem(value: string, most: number, what = 'a percentage'): string | null {
  if (
    !AMOUNT.test(value) ||
    !isPositiveAmount(value) ||
    compareAmounts(value, String(most)) === 1
  ) {
    return `Enter ${what} above 0, up to ${most}.`;
  }
  return decimals(value) > 6 ? 'Use at most 6 decimals.' : null;
}

const countProblem = (value: string, least: number, most: number): string | null =>
  WHOLE.test(value) && Number(value) >= least && Number(value) <= most
    ? null
    : `Enter a whole number from ${least} to ${most}.`;

const text = z.string().trim();

const chargeShape = {
  name: text,
  code: text,
  basis: text,
  value: text,
  minimum: text,
  maximum: text,
  timing: text,
  role: text,
};
export type ChargeFormValues = z.output<z.ZodObject<typeof chargeShape>>;

export const NEW_CHARGE: ChargeFormValues = {
  name: '',
  code: '',
  basis: 'PERCENT',
  value: '',
  minimum: '',
  maximum: '',
  timing: 'DEDUCTED',
  role: 'FEES',
};

/** One charge, on a small form of its own. `taken` are the codes of the product's other charges. */
export function chargeFormSchema(currencyCode: string, taken: readonly string[]) {
  return z
    .object({
      ...chargeShape,
      name: nameField("Enter the charge's name."),
      code: codeField("Enter the charge's code."),
    })
    .superRefine((charge, context) => {
      const report = (path: keyof ChargeFormValues, message: string | null) => {
        if (message !== null) context.addIssue({ code: 'custom', path: [path], message });
      };
      if (taken.includes(charge.code)) report('code', 'Another charge here has this code.');
      if (!isOneOf(BASES, charge.basis)) report('basis', 'Choose how the charge is stated.');
      if (!isOneOf(TIMINGS, charge.timing)) report('timing', 'Choose when it is paid.');
      if (!isOneOf(CHARGE_ROLES, charge.role)) report('role', 'Choose who keeps the money.');
      if (charge.role === 'INSURANCE_PAYABLE' && charge.timing === 'AT_PAYOFF') {
        report('timing', "An insurer's premium is never charged for clearing a loan.");
      }
      if (charge.basis !== 'PERCENT') {
        report('value', amountProblem(charge.value, currencyCode));
        return;
      }
      report('value', shareProblem(charge.value, 100));
      const least = charge.minimum === '' ? null : amountProblem(charge.minimum, currencyCode);
      const most = charge.maximum === '' ? null : amountProblem(charge.maximum, currencyCode);
      report('minimum', least);
      report(
        'maximum',
        most ??
          (charge.minimum !== '' &&
          charge.maximum !== '' &&
          least === null &&
          compareAmounts(charge.maximum, charge.minimum) === -1
            ? 'Enter at least as much as the least.'
            : null),
      );
    });
}

const shape = {
  effectiveFrom: text,
  amountMin: text,
  amountMax: text,
  annualRate: text,
  method: text,
  lateInterest: text,
  dayCount: text,
  roundingStep: text,

  frequency: text,
  instalmentsMin: text,
  instalmentsMax: text,
  dueDay: text,
  firstInstalmentDays: text,
  principalGrace: text,
  interestGrace: text,
  prepayment: text,

  depositMultiple: text,
  netPayPercent: text,
  tenureMonths: text,
  minimumShares: text,
  existingLoans: text,
  newMemberMonths: text,
  employerConfirms: z.boolean(),
  /** The steps of the version this one follows, in their order, which is kept. Never asked. */
  stepOrder: text,

  depositsCover: text,
  guarantorsCover: text,
  propertyCover: text,
  securityChecked: z.boolean(),

  charges: z.array(z.object(chargeShape)).max(CHARGES_MAX),
  penaltyBasis: text,
  penaltyValue: text,
  penaltyBase: text,
  penaltyTiming: text,
  penaltyGraceDays: text,
  penaltyMaximum: text,
  allocationOrder: text,

  offerDays: text,
  topUpAllowed: z.boolean(),
  tranchesAllowed: z.boolean(),
  policyId: text,
  mappingSetId: text,
  authorityReference: text,
};
/** What the form holds while it is filled in: a choice not made yet is ''. */
export type RulesFormValues = z.output<z.ZodObject<typeof shape>>;
type Field = keyof RulesFormValues;

/** Due on a set day only when instalments follow the months. */
export const hasDueDay = (frequency: string) =>
  frequency === 'MONTHLY' || frequency === 'QUARTERLY';

/** The checks of the applicant that are numbers, each with what the platform takes. */
export const CHECKS: readonly {
  type: RuleType;
  field: 'depositMultiple' | 'netPayPercent' | 'tenureMonths' | 'minimumShares' | 'existingLoans';
  problem: (value: string, currencyCode: string) => string | null;
}[] = [
  {
    type: 'DEPOSIT_MULTIPLE',
    field: 'depositMultiple',
    problem: (value) => shareProblem(value, 100, 'a number'),
  },
  { type: 'NET_PAY', field: 'netPayPercent', problem: (value) => shareProblem(value, 100) },
  { type: 'TENURE', field: 'tenureMonths', problem: (value) => countProblem(value, 1, 120) },
  { type: 'SHARES', field: 'minimumShares', problem: amountProblem },
  {
    type: 'EXISTING_LOANS',
    field: 'existingLoans',
    problem: (value) => countProblem(value, 1, 20),
  },
];

const COVERS: readonly {
  kind: SecurityKind;
  field: 'depositsCover' | 'guarantorsCover' | 'propertyCover';
}[] = [
  { kind: 'DEPOSITS', field: 'depositsCover' },
  { kind: 'GUARANTORS', field: 'guarantorsCover' },
  { kind: 'COLLATERAL', field: 'propertyCover' },
];

/** Whether somebody confirms the security: always when other people or property back the loan. */
const confirmsSecurity = (values: RulesFormValues): boolean =>
  values.guarantorsCover !== '' ||
  values.propertyCover !== '' ||
  (values.depositsCover !== '' && values.securityChecked);

/**
 * A product's whole rules as the form holds them. Every rule is checked in one place, so each step's
 * problems show whatever the steps after it still lack.
 */
export function rulesFormSchema(currencyCode: string) {
  return z.object(shape).superRefine((values, context) => {
    const report = (path: Field, message: string | null) => {
      if (message !== null) context.addIssue({ code: 'custom', path: [path], message });
    };
    const choice = (field: Field, choices: readonly string[], message: string) => {
      if (!isOneOf(choices, values[field] as string)) report(field, message);
    };
    const optional = (field: Field, problem: (value: string) => string | null) => {
      const value = values[field] as string;
      if (value !== '') report(field, problem(value));
    };

    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.effectiveFrom)) {
      report('effectiveFrom', 'Choose the day they apply from.');
    }
    const least = amountProblem(values.amountMin, currencyCode);
    const most = amountProblem(values.amountMax, currencyCode);
    report('amountMin', least);
    report(
      'amountMax',
      most ??
        (least === null && compareAmounts(values.amountMax, values.amountMin) === -1
          ? 'Enter at least as much as the smallest loan.'
          : null),
    );
    report('annualRate', rateProblem(values.annualRate));
    choice('method', METHODS, 'Choose how interest is worked out.');
    if (values.method !== 'FLAT') {
      choice('lateInterest', LATE_INTERESTS, 'Choose what happens when a member pays late.');
    }
    choice('dayCount', DAY_COUNTS, 'Choose how the days are counted.');
    report(
      'roundingStep',
      amountProblem(values.roundingStep, currencyCode) ??
        (least === null && compareAmounts(values.roundingStep, values.amountMin) === 1
          ? 'Enter no more than the smallest loan.'
          : null),
    );

    checkRepaying(values, choice, report);

    for (const { field, problem } of CHECKS) {
      optional(field, (value) => problem(value, currencyCode));
    }
    optional('newMemberMonths', (value) => countProblem(value, 1, 120));
    for (const { field } of COVERS) optional(field, (value) => shareProblem(value, 100));

    if (!isComponentOrder(values.allocationOrder)) {
      report('allocationOrder', 'Choose what a payment covers first.');
    }
    if (values.penaltyBasis !== '') {
      report(
        'penaltyValue',
        values.penaltyBasis === 'FLAT'
          ? amountProblem(values.penaltyValue, currencyCode)
          : shareProblem(values.penaltyValue, 100),
      );
      if (values.penaltyBasis === 'PERCENT') {
        choice('penaltyBase', PENALTY_BASES, 'Choose what it is a part of.');
      }
      optional('penaltyGraceDays', (value) => countProblem(value, 0, 365));
      optional('penaltyMaximum', (value) => amountProblem(value, currencyCode));
    }

    report('offerDays', countProblem(values.offerDays, 1, 365));
    if (!UUID_PATTERN.test(values.policyId)) report('policyId', 'Choose the approval rules.');
    if (!UUID_PATTERN.test(values.mappingSetId)) {
      report('mappingSetId', 'Choose the account mapping set.');
    }
    if (values.authorityReference.length > 200) {
      report('authorityReference', 'Keep the reference to 200 characters.');
    }
  });
}

const isComponentOrder = (value: string): boolean =>
  value.split(',').sort().join() === [...COMPONENTS].sort().join();

const rateProblem = (value: string): string | null =>
  !AMOUNT.test(value) || compareAmounts(value, '200') === 1
    ? 'Enter a percentage from 0 to 200.'
    : null;

function checkRepaying(
  values: RulesFormValues,
  choice: (field: Field, choices: readonly string[], message: string) => void,
  report: (path: Field, message: string | null) => void,
) {
  choice('frequency', FREQUENCIES, 'Choose how often an instalment is due.');
  choice('prepayment', PREPAYMENTS, 'Choose what paying early changes.');
  const fewest = countProblem(values.instalmentsMin, 1, INSTALMENTS_MAX);
  const most = countProblem(values.instalmentsMax, 1, INSTALMENTS_MAX);
  report('instalmentsMin', fewest);
  report(
    'instalmentsMax',
    most ??
      (fewest === null && Number(values.instalmentsMax) < Number(values.instalmentsMin)
        ? 'Enter at least as many as the fewest.'
        : null),
  );
  if (hasDueDay(values.frequency) && values.dueDay !== '') {
    report('dueDay', countProblem(values.dueDay, 1, 31));
  }
  if (values.firstInstalmentDays !== '') {
    report('firstInstalmentDays', countProblem(values.firstInstalmentDays, 0, 92));
  }
  if (values.method === 'BULLET') return;
  const grace =
    values.principalGrace === '' ? null : countProblem(values.principalGrace, 0, INSTALMENTS_MAX);
  const principalGrace = Number(values.principalGrace);
  report(
    'principalGrace',
    grace ??
      (fewest === null && principalGrace >= Number(values.instalmentsMin)
        ? 'Enter fewer than the fewest instalments.'
        : null),
  );
  if (values.interestGrace === '') return;
  report(
    'interestGrace',
    countProblem(values.interestGrace, 0, INSTALMENTS_MAX) ??
      (grace === null && Number(values.interestGrace) > principalGrace
        ? 'Enter no more than the instalments before the loan itself is paid back.'
        : null),
  );
}

const countOrZero = (value: string) => (value === '' ? 0 : Number(value));
const countOrNull = (value: string) => (value === '' ? null : Number(value));
const textOrNull = (value: string) => (value === '' ? null : value);

/** A charge as the record words it. */
export const statedCharge = (charge: ChargeFormValues): Charge => ({
  name: charge.name,
  code: charge.code.toUpperCase(),
  basis: charge.basis as Charge['basis'],
  value: charge.value,
  minimum: charge.basis === 'PERCENT' ? textOrNull(charge.minimum) : null,
  maximum: charge.basis === 'PERCENT' ? textOrNull(charge.maximum) : null,
  timing: charge.timing as Charge['timing'],
  role: charge.role as Charge['role'],
});

/** The chosen steps in the order the version before has them; a new one comes last. */
function routeOf(values: RulesFormValues): RouteStage[] {
  const chosen: RouteStage[] = [
    'APPRAISAL',
    ...(values.employerConfirms ? (['EMPLOYER_CONFIRMATION'] as const) : []),
    ...(confirmsSecurity(values) ? (['SECURITY_CONFIRMATION'] as const) : []),
  ];
  const before = values.stepOrder.split(',');
  const kept = before.flatMap((step) => chosen.filter((stage) => stage === step));
  return [...kept, ...chosen.filter((stage) => !kept.includes(stage))];
}

/** The rules the values state, for the review and for the wire. Call it with checked values only. */
export function statedRules(values: RulesFormValues): LoanRules {
  const bullet = values.method === 'BULLET';
  return {
    amountMin: values.amountMin,
    amountMax: values.amountMax,
    method: values.method as LoanRules['method'],
    annualRate: values.annualRate,
    lateInterest:
      values.method === 'FLAT'
        ? 'AS_SCHEDULED'
        : (values.lateInterest as LoanRules['lateInterest']),
    dayCount: values.dayCount as LoanRules['dayCount'],
    frequency: values.frequency as LoanRules['frequency'],
    instalmentsMin: Number(values.instalmentsMin),
    instalmentsMax: Number(values.instalmentsMax),
    principalGrace: bullet ? 0 : countOrZero(values.principalGrace),
    interestGrace: bullet ? 0 : countOrZero(values.interestGrace),
    dueDay: hasDueDay(values.frequency) ? countOrNull(values.dueDay) : null,
    firstInstalmentDays: countOrZero(values.firstInstalmentDays),
    roundingStep: values.roundingStep,
    allocationOrder: values.allocationOrder.split(',') as Component[],
    prepayment: values.prepayment as LoanRules['prepayment'],
    checks: CHECKS.flatMap(({ type, field }) =>
      values[field] === '' ? [] : [{ type, limit: values[field] }],
    ),
    route: routeOf(values),
    newMemberMonths: countOrNull(values.newMemberMonths),
    security: COVERS.flatMap(({ kind, field }) =>
      values[field] === '' ? [] : [{ kind, coverPercent: values[field] }],
    ),
    charges: values.charges.map(statedCharge),
    penalty:
      values.penaltyBasis === ''
        ? null
        : {
            basis: values.penaltyBasis as Charge['basis'],
            value: values.penaltyValue,
            base:
              values.penaltyBasis === 'PERCENT'
                ? (values.penaltyBase as (typeof PENALTY_BASES)[number])
                : null,
            graceDays: countOrZero(values.penaltyGraceDays),
            monthly: values.penaltyTiming === 'MONTHLY',
            maximum: textOrNull(values.penaltyMaximum),
          },
    offerDays: Number(values.offerDays),
    topUpAllowed: values.topUpAllowed,
    tranchesAllowed: values.tranchesAllowed,
    authorityReference: textOrNull(values.authorityReference),
    mappingSetId: values.mappingSetId,
    policyId: values.policyId,
  };
}

/** The wire's terms. What was left out is not sent. */
export function rulesBody(values: RulesFormValues) {
  const rules = statedRules(values);
  return {
    effective_from: toWireDate(values.effectiveFrom),
    amount_min: rules.amountMin,
    amount_max: rules.amountMax,
    interest: {
      method: rules.method,
      annual_rate: rules.annualRate,
      late_interest: rules.lateInterest,
      day_count: rules.dayCount,
    },
    repayment: {
      frequency: rules.frequency,
      instalments_min: rules.instalmentsMin,
      instalments_max: rules.instalmentsMax,
      principal_grace: rules.principalGrace,
      interest_grace: rules.interestGrace,
      due_day: rules.dueDay ?? undefined,
      first_instalment_days: rules.firstInstalmentDays,
      rounding_step: rules.roundingStep,
      allocation_order: rules.allocationOrder,
      prepayment_mode: rules.prepayment,
    },
    appraisal: {
      rules: rules.checks,
      route: rules.route,
      new_member_months: rules.newMemberMonths ?? undefined,
    },
    security: rules.security.map(({ kind, coverPercent }) => ({
      kind,
      cover_percent: coverPercent,
    })),
    charges: rules.charges.map(({ minimum, maximum, ...charge }) => ({
      ...charge,
      minimum: minimum ?? undefined,
      maximum: maximum ?? undefined,
    })),
    penalty: rules.penalty
      ? {
          basis: rules.penalty.basis,
          value: rules.penalty.value,
          base: rules.penalty.base ?? undefined,
          grace_days: rules.penalty.graceDays,
          monthly: rules.penalty.monthly,
          maximum: rules.penalty.maximum ?? undefined,
        }
      : undefined,
    offer: { acceptance_methods: ['SIGNED_AGREEMENT'], days: rules.offerDays },
    top_up_allowed: rules.topUpAllowed,
    tranches_allowed: rules.tranchesAllowed,
    authority_approval_reference: rules.authorityReference ?? undefined,
    mapping_set_id: rules.mappingSetId,
    approval_policy_id: rules.policyId,
  };
}

const plain = (amount: string | null | undefined) => (amount ? trimTrailingZeros(amount) : '');
const digits = (count: number | null | undefined) => (count == null ? '' : String(count));
/** A count that is usually none, which the form leaves blank. */
const some = (count: number | undefined) => (count ? String(count) : '');

export const USUAL_ORDER = 'PENALTY,FEE,INTEREST,PRINCIPAL';
/** The loan itself is paid last in each, as SACCOs do. Any other order an approved version has is
 * kept, and offered beside these. */
export const ORDERS = [
  USUAL_ORDER,
  'PENALTY,INTEREST,FEE,PRINCIPAL',
  'FEE,PENALTY,INTEREST,PRINCIPAL',
  'FEE,INTEREST,PENALTY,PRINCIPAL',
  'INTEREST,PENALTY,FEE,PRINCIPAL',
  'INTEREST,FEE,PENALTY,PRINCIPAL',
];

/** A new version usually changes one rule of the approved one. Its start is its own, so it is never
 * copied. */
export function rulesDefaults(
  approved: LoanVersion | null,
  offered: { mappingSets: readonly string[]; policies: readonly string[] },
): RulesFormValues {
  const rules = approved?.rules;
  const check = (type: RuleType) => plain(rules?.checks.find((rule) => rule.type === type)?.limit);
  const cover = (kind: SecurityKind) =>
    plain(rules?.security.find((asked) => asked.kind === kind)?.coverPercent);
  const penalty = rules?.penalty;
  const known = (ids: readonly string[], id = '') => (ids.includes(id) ? id : '');
  return {
    effectiveFrom: '',
    amountMin: plain(rules?.amountMin),
    amountMax: plain(rules?.amountMax),
    annualRate: plain(rules?.annualRate),
    method: rules?.method ?? '',
    lateInterest: rules?.lateInterest ?? '',
    dayCount: rules?.dayCount ?? 'ACTUAL_365',
    roundingStep: rules ? plain(rules.roundingStep) : '1',
    frequency: rules?.frequency ?? 'MONTHLY',
    instalmentsMin: digits(rules?.instalmentsMin),
    instalmentsMax: digits(rules?.instalmentsMax),
    dueDay: digits(rules?.dueDay),
    firstInstalmentDays: some(rules?.firstInstalmentDays),
    principalGrace: some(rules?.principalGrace),
    interestGrace: some(rules?.interestGrace),
    prepayment: rules?.prepayment ?? '',
    depositMultiple: check('DEPOSIT_MULTIPLE'),
    netPayPercent: check('NET_PAY'),
    tenureMonths: check('TENURE'),
    minimumShares: check('SHARES'),
    existingLoans: check('EXISTING_LOANS'),
    newMemberMonths: digits(rules?.newMemberMonths),
    employerConfirms: rules?.route.includes('EMPLOYER_CONFIRMATION') ?? false,
    stepOrder: rules?.route.join(',') ?? '',
    depositsCover: cover('DEPOSITS'),
    guarantorsCover: cover('GUARANTORS'),
    propertyCover: cover('COLLATERAL'),
    securityChecked: rules?.route.includes('SECURITY_CONFIRMATION') ?? false,
    charges: (rules?.charges ?? []).map((charge) => ({
      ...charge,
      value: plain(charge.value),
      minimum: plain(charge.minimum),
      maximum: plain(charge.maximum),
    })),
    penaltyBasis: penalty?.basis ?? '',
    penaltyValue: plain(penalty?.value),
    penaltyBase: penalty?.base ?? 'INSTALMENT',
    penaltyTiming: penalty?.monthly ? 'MONTHLY' : 'ONCE',
    penaltyGraceDays: some(penalty?.graceDays),
    penaltyMaximum: plain(penalty?.maximum),
    allocationOrder: rules?.allocationOrder.join(',') ?? USUAL_ORDER,
    offerDays: rules ? digits(rules.offerDays) : '14',
    topUpAllowed: rules?.topUpAllowed ?? false,
    tranchesAllowed: rules?.tranchesAllowed ?? false,
    policyId: known(offered.policies, rules?.policyId),
    mappingSetId: known(offered.mappingSets, rules?.mappingSetId),
    authorityReference: rules?.authorityReference ?? '',
  };
}
