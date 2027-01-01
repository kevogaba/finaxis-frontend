import { compareDecimals, decimalsOf, withDecimals } from './decimals.mts';
import { objectBody, problem } from './http.mts';

/**
 * The terms of a loan product's version as the wire holds them (platform #605, `LoanTermsPartsApiDtos`),
 * read and judged as `LoanTermsRules` does. They are kept as they were sent, with what was left out
 * as `null`, so a read answers what the platform would.
 */

export interface FakeLoanCharge {
  code: string;
  name: string;
  basis: 'FLAT' | 'PERCENT';
  value: string;
  minimum: string | null;
  maximum: string | null;
  timing: 'DEDUCTED' | 'CAPITALISED' | 'PERIODIC' | 'AT_PAYOFF';
  role: 'FEES' | 'INSURANCE_PAYABLE';
}

export interface FakeLoanTerms {
  amount_min: string;
  amount_max: string;
  interest: {
    method: 'REDUCING_ANNUITY' | 'REDUCING_EQUAL_PRINCIPAL' | 'FLAT' | 'BULLET';
    annual_rate: string;
    late_interest: 'ACTUAL_BALANCE' | 'AS_SCHEDULED';
    day_count: 'ACTUAL_365' | 'ACTUAL_360' | 'ACTUAL_ACTUAL' | 'THIRTY_360';
  };
  repayment: {
    frequency: 'WEEKLY' | 'FORTNIGHTLY' | 'MONTHLY' | 'QUARTERLY';
    instalments_min: number;
    instalments_max: number;
    principal_grace: number;
    interest_grace: number;
    due_day: number | null;
    first_instalment_days: number;
    rounding_step: string;
    allocation_order: ('PENALTY' | 'FEE' | 'INTEREST' | 'PRINCIPAL')[];
    prepayment_mode: 'REDUCE_TERM' | 'REDUCE_INSTALMENT';
  };
  appraisal: {
    rules: {
      type: 'DEPOSIT_MULTIPLE' | 'NET_PAY' | 'TENURE' | 'SHARES' | 'EXISTING_LOANS';
      limit: string;
    }[];
    route: ('EMPLOYER_CONFIRMATION' | 'APPRAISAL' | 'SECURITY_CONFIRMATION')[];
    new_member_months: number | null;
  };
  security: { kind: 'DEPOSITS' | 'GUARANTORS' | 'COLLATERAL'; cover_percent: string }[];
  charges: FakeLoanCharge[];
  penalty: {
    basis: 'FLAT' | 'PERCENT';
    value: string;
    base: 'INSTALMENT' | 'PRINCIPAL' | null;
    grace_days: number;
    monthly: boolean;
    maximum: string | null;
  } | null;
  offer: { acceptance_methods: 'SIGNED_AGREEMENT'[]; days: number };
  top_up_allowed: boolean;
  tranches_allowed: boolean;
  authority_approval_reference: string | null;
  mapping_set_id: string;
  approval_policy_id: string;
}

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Body = Record<string, unknown>;

const invalid = () => problem(400, 'validation_failed', 'Validation failed.');
const required = <T,>(value: T | null): T => {
  if (value === null) throw invalid();
  return value;
};

function oneOf<T extends string>(value: unknown, values: readonly T[]): T | null {
  if (value === undefined || value === null) return null;
  const known = values.find((candidate) => candidate === value);
  if (known === undefined) throw invalid();
  return known;
}
function amount(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !AMOUNT.test(value)) throw invalid();
  return value;
}
function whole(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value)) throw invalid();
  return value;
}
function text(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalid();
  return value;
}
function flag(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw invalid();
  return value;
}
function id(value: unknown): string {
  const given = required(text(value));
  if (!UUID.test(given)) throw problem(400, 'invalid_json', 'Malformed request body.');
  return given;
}
function list<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw invalid();
  return value.map(read);
}

const BASES = ['FLAT', 'PERCENT'] as const;

const chargeOf = (value: unknown): FakeLoanCharge => {
  const body = objectBody(value, [
    ...['code', 'name', 'basis', 'value', 'minimum', 'maximum', 'timing', 'role'],
  ]);
  return {
    code: required(text(body.code)),
    name: required(text(body.name)),
    basis: required(oneOf(body.basis, BASES)),
    value: required(amount(body.value)),
    minimum: amount(body.minimum),
    maximum: amount(body.maximum),
    timing: required(
      oneOf(body.timing, ['DEDUCTED', 'CAPITALISED', 'PERIODIC', 'AT_PAYOFF'] as const),
    ),
    role: oneOf(body.role, ['FEES', 'INSURANCE_PAYABLE'] as const) ?? 'FEES',
  };
};

function penaltyOf(value: unknown): FakeLoanTerms['penalty'] {
  if (value === undefined || value === null) return null;
  const body = objectBody(value, ['basis', 'value', 'base', 'grace_days', 'monthly', 'maximum']);
  return {
    basis: required(oneOf(body.basis, BASES)),
    value: required(amount(body.value)),
    base: oneOf(body.base, ['INSTALMENT', 'PRINCIPAL'] as const),
    grace_days: whole(body.grace_days) ?? 0,
    monthly: flag(body.monthly),
    maximum: amount(body.maximum),
  };
}

function repaymentOf(value: unknown): FakeLoanTerms['repayment'] {
  const body = objectBody(value, [
    ...['frequency', 'instalments_min', 'instalments_max', 'principal_grace', 'interest_grace'],
    ...['due_day', 'first_instalment_days', 'rounding_step', 'allocation_order'],
    'prepayment_mode',
  ]);
  return {
    frequency: required(
      oneOf(body.frequency, ['WEEKLY', 'FORTNIGHTLY', 'MONTHLY', 'QUARTERLY'] as const),
    ),
    instalments_min: required(whole(body.instalments_min)),
    instalments_max: required(whole(body.instalments_max)),
    principal_grace: whole(body.principal_grace) ?? 0,
    interest_grace: whole(body.interest_grace) ?? 0,
    due_day: whole(body.due_day),
    first_instalment_days: whole(body.first_instalment_days) ?? 0,
    rounding_step: required(amount(body.rounding_step)),
    allocation_order: list(body.allocation_order, (item) =>
      required(oneOf(item, ['PENALTY', 'FEE', 'INTEREST', 'PRINCIPAL'] as const)),
    ),
    prepayment_mode: required(
      oneOf(body.prepayment_mode, ['REDUCE_TERM', 'REDUCE_INSTALMENT'] as const),
    ),
  };
}

function appraisalOf(value: unknown): FakeLoanTerms['appraisal'] {
  const body = objectBody(value, ['rules', 'route', 'new_member_months']);
  return {
    rules: list(body.rules, (item) => {
      const rule = objectBody(item, ['type', 'limit']);
      return {
        type: required(
          oneOf(rule.type, [
            ...(['DEPOSIT_MULTIPLE', 'NET_PAY', 'TENURE', 'SHARES', 'EXISTING_LOANS'] as const),
          ]),
        ),
        limit: required(amount(rule.limit)),
      };
    }),
    route: list(body.route, (item) =>
      required(
        oneOf(item, ['EMPLOYER_CONFIRMATION', 'APPRAISAL', 'SECURITY_CONFIRMATION'] as const),
      ),
    ),
    new_member_months: whole(body.new_member_months),
  };
}

/** The terms of a proposal and its start, `dd-MM-yyyy`. Malformed ones are refused as Jackson and the
 * bean validation do. */
export function loanTermsOf(raw: unknown): { terms: FakeLoanTerms; effectiveFrom: string } {
  const body: Body = objectBody(raw, [
    ...['effective_from', 'amount_min', 'amount_max', 'interest', 'repayment', 'appraisal'],
    ...['security', 'charges', 'penalty', 'offer', 'top_up_allowed', 'tranches_allowed'],
    ...['authority_approval_reference', 'mapping_set_id', 'approval_policy_id'],
  ]);
  const effectiveFrom = required(text(body.effective_from));
  if (!/^\d{2}-\d{2}-\d{4}$/.test(effectiveFrom)) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  const interest = objectBody(body.interest, [
    ...['method', 'annual_rate', 'late_interest', 'day_count'],
  ]);
  const offer = objectBody(body.offer, ['acceptance_methods', 'days']);
  return {
    effectiveFrom,
    terms: {
      amount_min: required(amount(body.amount_min)),
      amount_max: required(amount(body.amount_max)),
      interest: {
        method: required(
          oneOf(interest.method, [
            ...(['REDUCING_ANNUITY', 'REDUCING_EQUAL_PRINCIPAL', 'FLAT', 'BULLET'] as const),
          ]),
        ),
        annual_rate: required(amount(interest.annual_rate)),
        late_interest: required(
          oneOf(interest.late_interest, ['ACTUAL_BALANCE', 'AS_SCHEDULED'] as const),
        ),
        day_count: required(
          oneOf(interest.day_count, [
            ...(['ACTUAL_365', 'ACTUAL_360', 'ACTUAL_ACTUAL', 'THIRTY_360'] as const),
          ]),
        ),
      },
      repayment: repaymentOf(body.repayment),
      appraisal: appraisalOf(body.appraisal),
      security: list(body.security, (item) => {
        const asked = objectBody(item, ['kind', 'cover_percent']);
        return {
          kind: required(oneOf(asked.kind, ['DEPOSITS', 'GUARANTORS', 'COLLATERAL'] as const)),
          cover_percent: required(amount(asked.cover_percent)),
        };
      }),
      charges: list(body.charges, chargeOf),
      penalty: penaltyOf(body.penalty),
      offer: {
        acceptance_methods: list(offer.acceptance_methods, (item) =>
          required(oneOf(item, ['SIGNED_AGREEMENT'] as const)),
        ),
        days: required(whole(offer.days)),
      },
      top_up_allowed: flag(body.top_up_allowed),
      tranches_allowed: flag(body.tranches_allowed),
      authority_approval_reference: text(body.authority_approval_reference),
      mapping_set_id: id(body.mapping_set_id),
      approval_policy_id: id(body.approval_policy_id),
    },
  };
}

const digitsOf = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
const between = (value: number, least: number, most: number) => value >= least && value <= most;
const distinct = (values: readonly unknown[]) => new Set(values).size === values.length;

/** The most each rule may ask for; `SHARES` is an amount. */
const LARGEST = { DEPOSIT_MULTIPLE: 100, NET_PAY: 100, TENURE: 120, EXISTING_LOANS: 20 } as const;

/** The first thing wrong with the terms, and the field of the request it is about, or `null`. */
export function loanTermsProblem(
  terms: FakeLoanTerms,
  currency: string,
): { field: string; detail: string } | null {
  const isAmount = (value: string) => Number(value) > 0 && decimalsOf(value) <= digitsOf(currency);
  const isShare = (value: string) => Number(value) > 0 && Number(value) <= 100;
  const isValue = (basis: string, value: string) =>
    basis === 'FLAT' ? isAmount(value) : isShare(value);
  const { interest, repayment, appraisal, security, charges, penalty, offer } = terms;
  const confirmed = appraisal.route.includes('SECURITY_CONFIRMATION');
  const checks: [boolean, string, string][] = [
    [isAmount(terms.amount_min), 'amount_min', 'The smallest loan is an amount above zero.'],
    [
      isAmount(terms.amount_max) && compareDecimals(terms.amount_max, terms.amount_min) >= 0,
      'amount_max',
      'The largest loan is not below the smallest.',
    ],
    [
      isAmount(repayment.rounding_step) &&
        compareDecimals(repayment.rounding_step, terms.amount_min) <= 0,
      'repayment.rounding_step',
      'The rounding step is not above the smallest loan.',
    ],
    [
      Number(interest.annual_rate) <= 200,
      'interest.annual_rate',
      'The rate is a percent a year from 0 to 200, with 6 decimals at most.',
    ],
    [
      interest.method !== 'FLAT' || interest.late_interest === 'AS_SCHEDULED',
      'interest.late_interest',
      'Flat interest is always as scheduled.',
    ],
    [
      between(repayment.instalments_min, 1, repayment.instalments_max),
      'repayment.instalments_min',
      'The fewest instalments are at least 1 and not above the most.',
    ],
    [
      repayment.instalments_max <= 520,
      'repayment.instalments_max',
      'A loan has at most 520 instalments.',
    ],
    [
      repayment.allocation_order.length === 4 && distinct(repayment.allocation_order),
      'repayment.allocation_order',
      'The order names penalty, fee, interest and principal, each once.',
    ],
    [
      between(repayment.principal_grace, 0, repayment.instalments_min - 1),
      'repayment.principal_grace',
      'Fewer instalments than the shortest loan has may be without principal.',
    ],
    [
      between(repayment.interest_grace, 0, repayment.principal_grace),
      'repayment.interest_grace',
      'An instalment without interest is also one without principal.',
    ],
    [
      interest.method !== 'BULLET' || repayment.principal_grace === 0,
      'repayment.principal_grace',
      'A bullet loan pays its principal with the last instalment and has no grace.',
    ],
    [
      repayment.due_day === null ||
        (['MONTHLY', 'QUARTERLY'].includes(repayment.frequency) &&
          between(repayment.due_day, 1, 31)),
      'repayment.due_day',
      'The due day is one of the month, for monthly and quarterly instalments only.',
    ],
    [
      between(repayment.first_instalment_days, 0, 92),
      'repayment.first_instalment_days',
      'The first instalment waits from 0 to 92 days.',
    ],
    [
      distinct(appraisal.rules.map(({ type }) => type)),
      'appraisal.rules',
      'Each rule is stated once.',
    ],
    ...appraisal.rules.map(({ type, limit }, index): [boolean, string, string] => [
      type === 'SHARES'
        ? isAmount(limit)
        : Number(limit) > 0 &&
          Number(limit) <= LARGEST[type] &&
          (type === 'DEPOSIT_MULTIPLE' || type === 'NET_PAY' || decimalsOf(limit) === 0),
      `appraisal.rules[${index}]`,
      'The limit is not one of its rule.',
    ]),
    [
      appraisal.new_member_months === null || between(appraisal.new_member_months, 1, 120),
      'appraisal.new_member_months',
      'A member is new for 1 to 120 months.',
    ],
    [
      appraisal.route.includes('APPRAISAL') && distinct(appraisal.route),
      'appraisal.route',
      'The route has the appraisal, and no stage twice.',
    ],
    [
      confirmed || security.every(({ kind }) => kind === 'DEPOSITS'),
      'appraisal.route',
      'Guarantors and collateral need the stage that confirms them.',
    ],
    [!confirmed || security.length > 0, 'appraisal.route', 'There is no security to confirm.'],
    [
      distinct(security.map(({ kind }) => kind)),
      'security',
      'Each kind of security is stated once.',
    ],
    ...security.map(({ cover_percent }, index): [boolean, string, string] => [
      isShare(cover_percent),
      `security[${index}]`,
      'The cover is a percent above 0 and up to 100.',
    ]),
    [
      penalty === null || isValue(penalty.basis, penalty.value),
      'penalty.value',
      'A penalty is an amount above zero, or a percent up to 100.',
    ],
    [
      penalty === null || (penalty.base !== null) === (penalty.basis === 'PERCENT'),
      'penalty.base',
      'A penalty in percent, and no other, says what it is a part of.',
    ],
    [
      penalty === null || between(penalty.grace_days, 0, 365),
      'penalty.grace_days',
      'The days without a penalty are 0 to 365.',
    ],
    [
      penalty === null || penalty.maximum === null || isAmount(penalty.maximum),
      'penalty.maximum',
      'The most a penalty comes to is an amount above zero.',
    ],
    [
      charges.length <= 20 && distinct(charges.map(({ code }) => code)),
      'charges',
      'A product has at most 20 charges, each with a code of its own.',
    ],
    ...charges.map((charge, index): [boolean, string, string] => {
      const bounds = [charge.minimum, charge.maximum].filter((bound) => bound !== null);
      return [
        /^[A-Z][A-Z0-9_]{0,19}$/.test(charge.code) &&
          charge.name.trim() !== '' &&
          charge.name.length <= 200 &&
          isValue(charge.basis, charge.value) &&
          (bounds.length === 0 || charge.basis === 'PERCENT') &&
          bounds.every(isAmount) &&
          (bounds.length < 2 || compareDecimals(bounds[0] ?? '0', bounds[1] ?? '0') <= 0) &&
          !(charge.role === 'INSURANCE_PAYABLE' && charge.timing === 'AT_PAYOFF'),
        `charges[${index}]`,
        'The charge is not one a loan can have.',
      ];
    }),
    [
      offer.acceptance_methods.length > 0 && distinct(offer.acceptance_methods),
      'offer.acceptance_methods',
      'There is at least one way to accept an offer, and none twice.',
    ],
    [between(offer.days, 1, 365), 'offer.days', 'An offer stands for 1 to 365 days.'],
    [
      terms.authority_approval_reference === null ||
        (terms.authority_approval_reference.trim() !== '' &&
          terms.authority_approval_reference.length <= 200),
      'authority_approval_reference',
      'The reference is 1 to 200 characters.',
    ],
  ];
  const failed = checks.find(([holds]) => !holds);
  return failed ? { field: failed[1], detail: failed[2] } : null;
}

/** As the platform answers them: amounts at the currency's own decimals, a percentage without zeros. */
export function loanTermsWire(terms: FakeLoanTerms, currency: string): FakeLoanTerms {
  const money = (value: string) => withDecimals(value, digitsOf(currency));
  const plain = (value: string) => String(Number(value));
  const valueOf = (basis: string, value: string) =>
    basis === 'FLAT' ? money(value) : plain(value);
  const bound = (value: string | null) => (value === null ? null : money(value));
  return {
    ...terms,
    amount_min: money(terms.amount_min),
    amount_max: money(terms.amount_max),
    interest: { ...terms.interest, annual_rate: plain(terms.interest.annual_rate) },
    repayment: { ...terms.repayment, rounding_step: money(terms.repayment.rounding_step) },
    appraisal: {
      ...terms.appraisal,
      rules: terms.appraisal.rules.map(({ type, limit }) => ({
        type,
        limit: type === 'SHARES' ? money(limit) : plain(limit),
      })),
    },
    security: terms.security.map(({ kind, cover_percent }) => ({
      kind,
      cover_percent: plain(cover_percent),
    })),
    charges: terms.charges.map((charge) => ({
      ...charge,
      value: valueOf(charge.basis, charge.value),
      minimum: bound(charge.minimum),
      maximum: bound(charge.maximum),
    })),
    penalty: terms.penalty && {
      ...terms.penalty,
      value: valueOf(terms.penalty.basis, terms.penalty.value),
      maximum: bound(terms.penalty.maximum),
    },
  };
}
