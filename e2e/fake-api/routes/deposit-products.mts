import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeDepositProduct,
  FakeDepositProductVersion,
  FakeDepositProductType,
} from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { makerCheckerRequired, receiptsOnly } from './settings.mts';

/**
 * The products of member deposits (BOSA) and savings (FOSA) and their versioned rules (platform #587,
 * V126, `BosaProductController`, `SavingsProductController` and their versions' controllers). One
 * implementation serves both families, as on the platform, and neither finds the other's rows. Check
 * order: the permission, the product, the start's window, the family's and type's rules, the version
 * it follows, the pack's types, receipts, the mapping set and its control account, and last the
 * one-pending rule, which the platform's unique index answers at the insert.
 */

interface Family {
  slug: 'bosa' | 'savings';
  types: readonly FakeDepositProductType[];
  /** The account role its balances post through, which the mapping set must map. */
  controlRole: string;
}
const BOSA: Family = {
  slug: 'bosa',
  types: ['MEMBER_DEPOSIT'],
  controlRole: 'MEMBER_DEPOSITS',
};
const SAVINGS: Family = {
  slug: 'savings',
  types: ['ORDINARY', 'TARGET', 'CHILDREN', 'HOLIDAY', 'FIXED', 'CALL'],
  controlRole: 'SAVINGS_DEPOSITS',
};

const TERM_TYPES: readonly FakeDepositProductType[] = ['FIXED', 'CALL'];
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const PERCENT = /^\d{1,3}(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const wireDate = (iso: string) => iso.split('-').reverse().join('-');

function shift(iso: string, change: (date: Date) => void): string {
  const date = new Date(`${iso}T00:00:00Z`);
  change(date);
  return date.toISOString().slice(0, 10);
}

const refuse = (code: string, detail: string, status = 422) =>
  problem(status, `deposits.${code}`, detail);
const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');
const invalid = () => problem(400, 'validation_failed', 'Validation failed.');

const digitsOf = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
const decimalsOf = (value: string) => (value.split('.')[1] ?? '').replace(/0+$/, '').length;

/** The platform answers an amount at its currency's own decimals, and a percentage without zeros. */
const amountText = (amount: string, currency: string) => Number(amount).toFixed(digitsOf(currency));
const percentText = (percent: string) => String(Number(percent));

function productWire(product: FakeDepositProduct) {
  return {
    id: product.id,
    code: product.code,
    name: product.name,
    product_type: product.productType,
    currency_code: product.currencyCode,
    created_at: product.createdAt,
    row_version: 0,
  };
}

function versionWire(
  family: Family,
  version: FakeDepositProductVersion,
  { currencyCode }: FakeDepositProduct,
) {
  const { terms } = version;
  const amount = (value: string) => amountText(value, currencyCode);
  const charge = (value: string | null) => (value === null ? null : amount(value));
  return {
    id: version.id,
    [`${family.slug}_product_id`]: version.productId,
    version_number: version.versionNumber,
    status: version.status,
    effective_from: wireDate(terms.effectiveFrom),
    effective_to: version.effectiveTo === null ? null : wireDate(version.effectiveTo),
    currency_code: currencyCode,
    day_count: terms.dayCount,
    minimum_interest_balance: amount(terms.minimumInterestBalance),
    ...(family === SAVINGS
      ? {
          interest_payment: terms.interestPayment,
          rate_tiers: terms.rateTiers.map(({ from, rate }) => ({
            from: amount(from),
            rate: percentText(rate),
          })),
          tier_method: terms.tierMethod,
          minimum_balance: amount(terms.minimumBalance),
          withdrawal_limit_count: terms.withdrawalLimitCount,
          withdrawals_from: terms.withdrawalsFrom,
          withdrawals_to: terms.withdrawalsTo,
          charges:
            terms.charges === null
              ? null
              : {
                  withdrawal: charge(terms.charges.withdrawal),
                  monthly: charge(terms.charges.monthly),
                  below_minimum: charge(terms.charges.belowMinimum),
                },
          dormancy_months: terms.dormancyMonths,
          term_months_min: terms.termMonthsMin,
          term_months_max: terms.termMonthsMax,
          call_notice_days: terms.callNoticeDays,
          early_interest_percent:
            terms.earlyInterestPercent === null ? null : percentText(terms.earlyInterestPercent),
        }
      : {}),
    mapping_set_id: terms.mappingSetId,
    proposed_by: version.proposedBy,
    proposed_at: version.proposedAt,
    decided_by: version.decidedBy,
    decided_at: version.decidedAt,
    decision_reason: version.decisionReason,
    row_version: version.rowVersion,
  };
}

/** Every product of the tenant: the two families share their codes. */
const allProducts = ({ state, organisation }: AccessContext) =>
  (state.depositProducts ?? []).filter((product) => product.organisationId === organisation.id);
const productsOf = (access: AccessContext, family: Family) =>
  allProducts(access).filter((product) => family.types.includes(product.productType));

function findProduct(access: AccessContext, family: Family, id: string | undefined) {
  const product = productsOf(access, family).find((row) => row.id === id);
  if (!product) throw notFound();
  return product;
}

const versionsOf = ({ state }: AccessContext, productId: string) =>
  (state.depositProductVersions ?? []).filter((version) => version.productId === productId);

function findVersion(access: AccessContext, family: Family, id: string | undefined) {
  const version = (access.state.depositProductVersions ?? []).find((row) => row.id === id);
  if (!version) throw notFound();
  return { version, product: findProduct(access, family, version.productId) };
}

function reader(context: RouteContext, family: Family): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, `${family.slug}_product.view`);
  return access;
}

function writer(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [permission]);
  requireTenantContext(access);
  requirePermission(access, permission);
  return access;
}

const create = (family: Family) => async (context: RouteContext) => {
  const raw = await readBody(context.req);
  const body = objectBody(raw, [
    ...['code', 'name'],
    ...(family === SAVINGS ? ['product_type'] : []),
  ]);
  const code = stringField(body, 'code', { required: true }) ?? '';
  const name = stringField(body, 'name', { required: true }) ?? '';
  const productType =
    family === BOSA ? 'MEMBER_DEPOSIT' : family.types.find((type) => type === body.product_type);
  if (productType === undefined) throw invalid();
  const access = writer(context, `${family.slug}_product.propose`);
  sendIdempotentWith(context, raw, () => {
    if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(code) || name.trim() === '' || name.length > 200) {
      throw refuse('product_invalid', 'The code or the name is not valid.');
    }
    if (allProducts(access).some((product) => product.code === code)) {
      throw refuse('product_code_taken', 'A deposit product with this code already exists.', 409);
    }
    const product: FakeDepositProduct = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      code,
      name,
      productType,
      currencyCode: access.organisation.baseCurrencyCode,
      createdAt: new Date().toISOString(),
    };
    access.state.depositProducts = [...(access.state.depositProducts ?? []), product];
    return { status: 201, body: productWire(product) };
  });
};

type Terms = FakeDepositProductVersion['terms'];
type Body = Record<string, unknown>;

function oneOf<T extends string>(body: Body, key: string, values: readonly T[]): T | null {
  const value = body[key] ?? null;
  if (value === null) return null;
  const known = values.find((candidate) => candidate === value);
  if (known === undefined) throw invalid();
  return known;
}

function matching(body: Body, key: string, pattern: RegExp): string | null {
  const value = body[key] ?? null;
  if (value === null) return null;
  if (typeof value !== 'string' || !pattern.test(value)) throw invalid();
  return value;
}

function whole(body: Body, key: string): number | null {
  const value = body[key] ?? null;
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value)) throw invalid();
  return value;
}

const required = <T,>(value: T | null): T => {
  if (value === null) throw invalid();
  return value;
};

function tiersOf(value: unknown): Terms['rateTiers'] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 20) throw invalid();
  return value.map((tier: unknown) => {
    const step = objectBody(tier, ['from', 'rate']);
    return {
      from: required(matching(step, 'from', AMOUNT)),
      rate: required(matching(step, 'rate', PERCENT)),
    };
  });
}

function chargesOf(value: unknown): Terms['charges'] {
  if (value === undefined || value === null) return null;
  const charges = objectBody(value, ['withdrawal', 'monthly', 'below_minimum']);
  return {
    withdrawal: matching(charges, 'withdrawal', AMOUNT),
    monthly: matching(charges, 'monthly', AMOUNT),
    belowMinimum: matching(charges, 'below_minimum', AMOUNT),
  };
}

function termsOf(family: Family, raw: unknown): Terms {
  const body = objectBody(raw, [
    ...['effective_from', 'day_count', 'minimum_interest_balance', 'mapping_set_id'],
    ...(family === SAVINGS
      ? [
          ...['interest_payment', 'rate_tiers', 'tier_method', 'minimum_balance'],
          ...['withdrawal_limit_count', 'withdrawals_from', 'withdrawals_to', 'charges'],
          ...['dormancy_months', 'term_months_min', 'term_months_max', 'call_notice_days'],
          'early_interest_percent',
        ]
      : []),
  ]);
  const from = stringField(body, 'effective_from', { required: true }) ?? '';
  if (!/^\d{2}-\d{2}-\d{4}$/.test(from)) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  return {
    effectiveFrom: wireDate(from),
    dayCount: required(
      oneOf(body, 'day_count', ['ACTUAL_365', 'ACTUAL_360', 'ACTUAL_ACTUAL'] as const),
    ),
    mappingSetId: required(matching(body, 'mapping_set_id', UUID)),
    minimumInterestBalance: matching(body, 'minimum_interest_balance', AMOUNT) ?? '0',
    interestPayment:
      family === BOSA
        ? 'YEARLY'
        : required(
            oneOf(body, 'interest_payment', [
              'NONE',
              'MONTHLY',
              'QUARTERLY',
              'YEARLY',
              'AT_MATURITY',
            ] as const),
          ),
    rateTiers: tiersOf(body.rate_tiers),
    tierMethod: oneOf(body, 'tier_method', ['WHOLE', 'SLICE'] as const),
    minimumBalance: matching(body, 'minimum_balance', AMOUNT) ?? '0',
    withdrawalLimitCount: whole(body, 'withdrawal_limit_count'),
    withdrawalsFrom: whole(body, 'withdrawals_from'),
    withdrawalsTo: whole(body, 'withdrawals_to'),
    charges: chargesOf(body.charges),
    dormancyMonths: whole(body, 'dormancy_months'),
    termMonthsMin: whole(body, 'term_months_min'),
    termMonthsMax: whole(body, 'term_months_max'),
    callNoticeDays: whole(body, 'call_notice_days'),
    earlyInterestPercent: matching(body, 'early_interest_percent', PERCENT),
  };
}

function requireStartInWindow(access: AccessContext, from: string): void {
  const today = businessDateOf(access.state, access.organisation.id);
  if (today === null) {
    throw refuse('business_date_missing', 'The organisation has no business date.', 409);
  }
  if (from < today) {
    throw refuse('effective_from_past', 'The terms must start on or after the business date.');
  }
  const latest = shift(today, (date) => {
    date.setUTCFullYear(date.getUTCFullYear() + 1);
  });
  if (from > latest) {
    throw refuse('effective_from_too_far', 'The terms must start within one year.');
  }
}

const within = (value: number | null, most: number) =>
  value !== null && value >= 1 && value <= most;
const isPercent = (value: string, scale: number) =>
  Number(value) <= 100 && decimalsOf(value) <= scale;

/** `savingsTermsProblem`, `BosaPolicy.problemWith`: the first thing wrong with the rules, or null. */
function problemWith(type: FakeDepositProductType, currency: string, terms: Terms): string | null {
  const charges = Object.values(terms.charges ?? {}).filter((charge) => charge !== null);
  const amounts = [
    ...terms.rateTiers.map(({ from }) => from),
    ...charges,
    terms.minimumInterestBalance,
    terms.minimumBalance,
  ];
  const first = (...checks: [boolean, string][]) => checks.find(([holds]) => !holds)?.[1] ?? null;
  const fits: [boolean, string] = [
    amounts.every((amount) => decimalsOf(amount) <= digitsOf(currency)),
    'An amount is not negative and fits the currency.',
  ];
  if (type === 'MEMBER_DEPOSIT') return first(fits);
  const paysNone = terms.interestPayment === 'NONE';
  const common = first(
    fits,
    [
      paysNone
        ? terms.rateTiers.length === 0 && terms.tierMethod === null
        : terms.rateTiers.length > 0 && terms.tierMethod !== null,
      'A product that pays interest states a rate table and how it applies.',
    ],
    [
      terms.rateTiers.every(
        ({ from, rate }, index) =>
          isPercent(rate, 6) &&
          (index === 0
            ? Number(from) === 0
            : Number(from) > Number(terms.rateTiers[index - 1]?.from)),
      ),
      'The first tier starts from 0 and each next one from a higher balance.',
    ],
  );
  if (common !== null) return common;
  const noMonths = terms.termMonthsMin === null && terms.termMonthsMax === null;
  if (TERM_TYPES.includes(type)) {
    const fixed = type === 'FIXED';
    return first(
      [terms.interestPayment === 'AT_MATURITY', 'A term deposit pays when the term ends.'],
      [
        Number(terms.minimumBalance) === 0 &&
          terms.withdrawalLimitCount === null &&
          terms.withdrawalsFrom === null &&
          terms.withdrawalsTo === null &&
          terms.charges === null &&
          terms.dormancyMonths === null,
        'A term deposit has no withdrawal, charge or dormancy rules.',
      ],
      [
        fixed
          ? within(terms.termMonthsMin, 120) &&
            within(terms.termMonthsMax, 120) &&
            Number(terms.termMonthsMax) >= Number(terms.termMonthsMin)
          : noMonths,
        'A fixed deposit, and only one, states its shortest and longest term.',
      ],
      [
        fixed ? terms.callNoticeDays === null : within(terms.callNoticeDays, 365),
        'A call deposit, and only one, states its notice.',
      ],
      [
        terms.earlyInterestPercent !== null && isPercent(terms.earlyInterestPercent, 2),
        'A term deposit states what part of its interest is kept when it ends early.',
      ],
    );
  }
  const months = [terms.withdrawalsFrom, terms.withdrawalsTo].filter((month) => month !== null);
  return first(
    [
      noMonths && terms.callNoticeDays === null && terms.earlyInterestPercent === null,
      'Only a fixed or call deposit states term rules.',
    ],
    [terms.interestPayment !== 'AT_MATURITY', 'Only a term deposit pays when the term ends.'],
    [within(terms.dormancyMonths, 120), 'A savings product states when an account is dormant.'],
    [
      terms.withdrawalLimitCount === null || terms.withdrawalLimitCount > 0,
      'A limit on withdrawals is at least 1 a month.',
    ],
    [
      months.length === 0 ||
        (type === 'HOLIDAY' && months.length === 2 && months.every((month) => within(month, 12))),
      'A holiday product, and only one, may state the months withdrawals are open.',
    ],
    [
      terms.charges === null || charges.some((charge) => Number(charge) > 0),
      'The charges state at least one amount above zero, or are left out.',
    ],
  );
}

/** `DepositTermsChecks.requireAdmissible`: at the proposal, and again at the approval. */
function requireAdmissible(
  access: AccessContext,
  family: Family,
  product: FakeDepositProduct,
  terms: Terms,
  predecessor: FakeDepositProductVersion | undefined,
): void {
  const wrong = problemWith(product.productType, product.currencyCode, terms);
  if (wrong !== null) throw refuse('terms_invalid', wrong);
  if (predecessor && terms.effectiveFrom <= predecessor.terms.effectiveFrom) {
    throw refuse('starts_before_predecessor', 'The terms must start after those they follow.');
  }
  const allowed = access.state.depositPack?.productTypesAllowed;
  if (allowed === undefined) {
    throw problem(409, 'regulatory.parameter_missing', 'The pack does not hold the parameter.');
  }
  if (!allowed.includes(product.productType)) {
    throw refuse('product_type_not_allowed', 'The pack does not allow products of this type.');
  }
  if (!receiptsOnly(access.state, access.organisation.id)) {
    throw refuse('receipts_required', 'Deposits are taken through receipts.', 409);
  }
  const set = (access.state.mappingSets ?? []).find((row) => row.id === terms.mappingSetId);
  if (!set) throw problem(404, 'accounting.mapping_set_not_found', 'Mapping set not found.');
  if (set.status !== 'APPROVED') {
    throw problem(409, 'accounting.mapping_set_not_approved', 'The set is not approved.');
  }
  // The fake keeps no posting rules for deposits: a set is right when it maps the family's own role.
  if (set.mappings[family.controlRole] === undefined) {
    throw refuse('control_account_wrong', 'The set must map the control account.');
  }
}

const approvedOf = (access: AccessContext, productId: string) =>
  versionsOf(access, productId).find((version) => version.status === 'APPROVED');

const propose = (family: Family) => async (context: RouteContext) => {
  const raw = await readBody(context.req);
  const terms = termsOf(family, raw);
  const access = writer(context, `${family.slug}_product.propose`);
  sendIdempotentWith(context, raw, () => {
    const product = findProduct(access, family, context.params.product_id);
    requireStartInWindow(access, terms.effectiveFrom);
    requireAdmissible(access, family, product, terms, approvedOf(access, product.id));
    const versions = versionsOf(access, product.id);
    if (versions.some((version) => version.status === 'PENDING')) {
      throw refuse('version_pending_exists', 'Another version is pending.', 409);
    }
    const version: FakeDepositProductVersion = {
      id: randomUUID(),
      productId: product.id,
      versionNumber: Math.max(0, ...versions.map((row) => row.versionNumber)) + 1,
      status: 'PENDING',
      effectiveTo: null,
      terms,
      proposedBy: access.claims.userId,
      proposedAt: new Date().toISOString(),
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      rowVersion: 0,
    };
    access.state.depositProductVersions = [...(access.state.depositProductVersions ?? []), version];
    return { status: 201, body: versionWire(family, version, product) };
  });
};

type Verb = 'approve' | 'reject' | 'withdraw';
const OUTCOMES = { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;

/** One decision. The proposer withdraws, never rejects, and approves only with the switch off. */
function decision(family: Family, verb: Verb) {
  return async (context: RouteContext): Promise<void> => {
    const raw = await readBody(context.req);
    const reason =
      verb === 'reject'
        ? stringField(objectBody(raw, ['reason']), 'reason', { required: false })
        : null;
    const access = writer(
      context,
      `${family.slug}_product.${verb === 'withdraw' ? 'propose' : 'approve'}`,
    );
    sendIdempotentWith(context, raw ?? {}, () => {
      if (verb === 'reject' && (reason === null || reason.trim() === '')) {
        throw refuse('reason_required', 'A reason is required.');
      }
      if (reason !== null && Array.from(reason).length > 500) {
        throw refuse('reason_too_long', 'The reason is longer than 500 characters.');
      }
      const { version, product } = findVersion(access, family, context.params.version_id);
      if (version.status !== 'PENDING') {
        throw refuse('version_not_pending', 'The version is not pending.', 409);
      }
      const isProposer = version.proposedBy === access.claims.userId;
      if (verb === 'withdraw' && !isProposer) {
        throw refuse('version_not_proposer', 'Only the proposer may withdraw it.', 403);
      }
      const needsAnother =
        verb === 'reject' ||
        makerCheckerRequired(
          access.state,
          access.organisation.id,
          'require_maker_checker_for_deposit_products',
        );
      if (verb !== 'withdraw' && isProposer && needsAnother) {
        throw refuse('version_self_decision', 'The proposer may not decide it.', 403);
      }
      if (verb === 'approve') {
        requireStartInWindow(access, version.terms.effectiveFrom);
        const predecessor = approvedOf(access, product.id);
        requireAdmissible(access, family, product, version.terms, predecessor);
        if (predecessor) {
          predecessor.status = 'SUPERSEDED';
          predecessor.effectiveTo = shift(version.terms.effectiveFrom, (date) => {
            date.setUTCDate(date.getUTCDate() - 1);
          });
          predecessor.rowVersion += 1;
        }
      }
      Object.assign(version, {
        status: OUTCOMES[verb],
        decidedBy: access.claims.userId,
        decidedAt: new Date().toISOString(),
        decisionReason: reason,
        rowVersion: version.rowVersion + 1,
      });
      return { status: 200, body: versionWire(family, version, product) };
    });
  };
}

const routesOf = (family: Family): Route[] => {
  const products = `/api/v1/tenant/${family.slug}-products`;
  const version = `/api/v1/tenant/${family.slug}-product-versions/:version_id`;
  return [
    route('GET', products, (context) => {
      const rows = productsOf(reader(context, family), family)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((product) => productWire(product));
      sendJson(context.res, 200, pageOf(rows, context.query));
    }),
    route('POST', products, create(family)),
    route('GET', `${products}/:product_id`, (context) => {
      const access = reader(context, family);
      const product = findProduct(access, family, context.params.product_id);
      sendJson(context.res, 200, productWire(product));
    }),
    route('GET', `${products}/:product_id/versions`, (context) => {
      const access = reader(context, family);
      const product = findProduct(access, family, context.params.product_id);
      const rows = versionsOf(access, product.id)
        .sort((a, b) => b.versionNumber - a.versionNumber)
        .map((row) => versionWire(family, row, product));
      sendJson(context.res, 200, pageOf(rows, context.query));
    }),
    route('POST', `${products}/:product_id/versions`, propose(family)),
    route('GET', version, (context) => {
      const found = findVersion(reader(context, family), family, context.params.version_id);
      sendJson(context.res, 200, versionWire(family, found.version, found.product));
    }),
    route('POST', `${version}/approve`, decision(family, 'approve')),
    route('POST', `${version}/reject`, decision(family, 'reject')),
    route('POST', `${version}/withdraw`, decision(family, 'withdraw')),
  ];
};

/** `SavingsInterestController` (platform #592): the days a product's interest was worked out for. */
const interestDays = (context: RouteContext): void => {
  const product = findProduct(reader(context, SAVINGS), SAVINGS, context.params.product_id);
  const rows = (context.state.interestDays ?? [])
    .filter(({ productId }) => productId === product.id)
    .sort((a, b) => b.accruedOn.localeCompare(a.accruedOn));
  const page = pageOf(rows, context.query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((day) => ({
      ...{ id: day.id, branch_id: day.branchId, accrued_on: wireOfIso(day.accruedOn) },
      ...{ status: day.status, accounts: day.accounts, posted_amount: day.posted },
      ...{ not_taken_back_amount: day.notTakenBack, currency_code: product.currencyCode },
      journal_entry_id: day.journalEntryId,
    })),
  });
};

export const depositProductRoutes: Route[] = [
  ...routesOf(BOSA),
  ...routesOf(SAVINGS),
  route('GET', '/api/v1/tenant/savings-products/:product_id/interest-runs', interestDays),
];
