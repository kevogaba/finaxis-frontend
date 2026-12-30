import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireAuthority,
  requireContext,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { isoOfWire, wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type {
  FakeDepositAccount,
  FakeDepositMovement,
  FakeDepositPlan,
  FakeDepositProductType,
  RunState,
} from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { invalidParameter } from './members.mts';
import { requiredWireDate } from './reports.mts';
import { cents, forbidden, statementPage, sumOf, wireAmount } from './share-accounts.mts';

/**
 * Members' deposit and savings accounts, what moved them and their statements (platform #588 and #594,
 * `BosaAccountController`, `SavingsAccountController` and the statements' controllers). Each family is
 * read where its own `view` code is held, and neither finds the other's accounts.
 */

export interface Family {
  slug: 'bosa' | 'savings';
  view: string;
  maintain: string;
  approve: string;
  productParam: string;
  statuses: readonly FakeDepositAccount['status'][];
}
export const BOSA: Family = {
  slug: 'bosa',
  view: 'bosa_deposit.view',
  maintain: 'bosa_deposit.maintain',
  approve: 'bosa_deposit.approve',
  productParam: 'bosa_product_id',
  statuses: ['OPEN', 'FROZEN', 'CLOSED'],
};
export const SAVINGS: Family = {
  slug: 'savings',
  view: 'savings.view',
  maintain: 'savings.maintain',
  approve: 'savings.approve',
  productParam: 'savings_product_id',
  statuses: ['OPEN', 'FROZEN', 'DORMANT', 'CLOSED'],
};

const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');

export const productOf = (state: RunState, account: FakeDepositAccount) => {
  const product = state.depositProducts?.find(({ id }) => id === account.productId);
  if (!product) throw new Error(`No product of account ${account.accountNumber}`);
  return product;
};

const isOf = (state: RunState, family: Family, account: FakeDepositAccount) =>
  (productOf(state, account).productType === 'MEMBER_DEPOSIT') === (family === BOSA);

/** An account's movements, the oldest first. */
export const movementsOf = (state: RunState, accountId: string) =>
  (state.depositMovements ?? [])
    .filter((movement) => movement.accountId === accountId)
    .sort((a, b) => a.valueDate.localeCompare(b.valueDate) || a.id.localeCompare(b.id));

const dayOrNull = (iso: string | null) => (iso === null ? null : wireOfIso(iso));

function wireAccount(state: RunState, family: Family, account: FakeDepositAccount) {
  const product = productOf(state, account);
  const balance = sumOf(movementsOf(state, account.id));
  const shared = {
    id: account.id,
    account_number: account.accountNumber,
    member_id: account.memberId,
    [family.productParam]: product.id,
    product_code: product.code,
    product_name: product.name,
    branch_id: account.branchId,
    status: account.status,
    currency_code: product.currencyCode,
    balance: wireAmount(balance),
    available_balance: wireAmount(Math.max(0, balance - cents(account.heldAmount))),
    opened_on: wireOfIso(account.openedOn),
    closed_on: dayOrNull(account.closedOn),
    row_version: 0,
  };
  if (family === BOSA) return { ...shared, interest_route: account.interestRoute };
  return {
    ...shared,
    product_type: product.productType,
    name: account.name,
    target: account.target && {
      amount: account.target.amount,
      target_on: wireOfIso(account.target.on),
    },
    last_member_activity_on: dayOrNull(account.lastMemberActivityOn),
    dormant_since: dayOrNull(account.dormantSince),
    term_running: account.termRunning,
  };
}

function visibilityOf(context: RouteContext, family: Family) {
  const access = requireContext(context);
  requireTenantContext(access);
  return { access, visibility: branchVisibility(access, family.view) };
}

const seesNothing = (visibility: BranchVisibility) => visibility !== 'all' && visibility.size === 0;

export function reader(context: RouteContext, family: Family) {
  const read = visibilityOf(context, family);
  if (seesNothing(read.visibility)) {
    throw problem(403, 'forbidden', `Missing permission: ${family.view}.`);
  }
  return read;
}

export const seen = (
  context: RouteContext,
  family: Family,
  organisationId: string,
  visibility: BranchVisibility,
) =>
  (context.state.depositAccounts ?? [])
    .filter(
      (account) =>
        account.organisationId === organisationId &&
        isOf(context.state, family, account) &&
        canSee(visibility, account.branchId),
    )
    .sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));

const list =
  (family: Family) =>
  (context: RouteContext): void => {
    const { access, visibility } = reader(context, family);
    const { query, state } = context;
    const idParam = (name: string) => {
      const value = query.get(name);
      if (value !== null && !UUID.test(value)) throw invalidParameter(name);
      return value;
    };
    const memberId = idParam('member_id');
    const productId = idParam(family.productParam);
    const branchId = idParam('branch_id');
    const status = query.get('status');
    if (status !== null && !family.statuses.some((value) => value === status)) {
      throw invalidParameter('status');
    }
    if (branchId !== null && !canSee(visibility, branchId)) throw forbidden();
    // An account's own number, or its member's: matched whole.
    const typed = (query.get('number') ?? '').trim().toUpperCase();
    const number = typed === '' ? null : typed;
    const memberOf = ({ memberId: id }: FakeDepositAccount) =>
      state.members?.find((member) => member.id === id)?.memberNumber;
    const rows = seen(context, family, access.organisation.id, visibility).filter(
      (account) =>
        (memberId === null || account.memberId === memberId) &&
        (productId === null || account.productId === productId) &&
        (branchId === null || account.branchId === branchId) &&
        (status === null || account.status === status) &&
        (number === null || account.accountNumber === number || memberOf(account) === number),
    );
    const page = pageOf(rows, query);
    sendJson(context.res, 200, {
      ...page,
      items: page.items.map((account) => wireAccount(state, family, account)),
    });
  };

export function visibleAccount(context: RouteContext, family: Family) {
  const { access, visibility } = reader(context, family);
  const id = context.params.account_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('account_id');
  const account = seen(context, family, access.organisation.id, visibility).find(
    (candidate) => candidate.id === id,
  );
  if (!account) throw visibility === 'all' ? notFound() : forbidden();
  return { access, account };
}

const detail =
  (family: Family) =>
  (context: RouteContext): void => {
    const { account } = visibleAccount(context, family);
    const wire = wireAccount(context.state, family, account);
    sendJson(
      context.res,
      200,
      family === BOSA
        ? wire
        : {
            account: wire,
            child: account.child && {
              name: account.child.name,
              born_on: wireOfIso(account.child.bornOn),
            },
          },
    );
  };

const movements =
  (family: Family) =>
  (context: RouteContext): void => {
    const { account } = visibleAccount(context, family);
    const all = movementsOf(context.state, account.id);
    const page = pageOf([...all].reverse(), context.query);
    const reversalOf = (movement: FakeDepositMovement) =>
      all.find(({ reversesMovementId }) => reversesMovementId === movement.id);
    sendJson(context.res, 200, {
      ...page,
      items: page.items.map((movement) => ({
        id: movement.id,
        movement_type: movement.type,
        amount: movement.amount,
        currency_code: productOf(context.state, account).currencyCode,
        value_date: wireOfIso(movement.valueDate),
        source_reference: movement.sourceReference,
        journal_entry_id: movement.journalEntryId,
        reverses_movement_id: movement.reversesMovementId,
        reversed_by_movement_id: reversalOf(movement)?.id ?? null,
        created_at: `${movement.valueDate}T09:00:00Z`,
        created_by: movement.createdBy,
      })),
    });
  };

const statement =
  (family: Family) =>
  (context: RouteContext): void => {
    const { state } = context;
    const { access, account } = visibleAccount(context, family);
    const { lines, window } = statementPage(
      context,
      access,
      account.id,
      movementsOf(state, account.id),
      state.depositMovements ?? [],
    );
    sendJson(context.res, 200, {
      deposit_account_id: account.id,
      account_number: account.accountNumber,
      member_id: account.memberId,
      currency_code: productOf(state, account).currencyCode,
      ...window,
      held_amount: account.heldAmount,
      accrued_interest: account.accruedInterest,
      items: lines.map(({ movement, balance }) => ({
        deposit_movement_id: movement.id,
        movement_type: movement.type,
        value_date: wireOfIso(movement.valueDate),
        amount: movement.amount,
        balance,
      })),
    });
  };

function memberStatement(context: RouteContext): void {
  const { query, state } = context;
  const memberId = context.params.member_id ?? '';
  if (!UUID.test(memberId)) throw invalidParameter('member_id');
  const from = requiredWireDate(query, 'from');
  const to = requiredWireDate(query, 'to');
  const { access, visibility: bosaVisibility } = visibilityOf(context, BOSA);
  const visibilities: [Family, BranchVisibility][] = [
    [BOSA, bosaVisibility],
    [SAVINGS, branchVisibility(access, SAVINGS.view)],
  ];
  if (visibilities.every(([, visibility]) => seesNothing(visibility))) {
    throw problem(403, 'forbidden', `Missing permission: ${BOSA.view}.`);
  }
  if (to < from) {
    throw problem(422, 'accounting.statement_window_invalid', 'The window ends before it starts.');
  }
  const sections = visibilities.map(([family, visibility]) => {
    if (seesNothing(visibility)) return null;
    const rows = seen(context, family, access.organisation.id, visibility).filter(
      (account) => account.memberId === memberId,
    );
    const page = pageOf(rows, query);
    return {
      ...page,
      items: page.items.map((account) => {
        const all = movementsOf(state, account.id);
        const product = productOf(state, account);
        return {
          deposit_account_id: account.id,
          account_number: account.accountNumber,
          product_name: product.name,
          product_type: product.productType,
          branch_id: account.branchId,
          status: account.status,
          currency_code: product.currencyCode,
          opening_balance: wireAmount(sumOf(all.filter((each) => each.valueDate < from))),
          closing_balance: wireAmount(sumOf(all.filter((each) => each.valueDate <= to))),
          held_amount: account.heldAmount,
          accrued_interest: account.accruedInterest,
        };
      }),
    };
  });
  // A member with no account here is told from one the caller may not know of.
  if (sections.every((section) => section === null || section.page.total_items === 0)) {
    const home = state.members?.find(({ id }) => id === memberId)?.homeBranchId;
    const may = visibilities.map(([, visibility]) => visibility);
    if (home === undefined || !may.some((visibility) => canSee(visibility, home))) {
      throw may.includes('all') ? notFound() : forbidden();
    }
  }
  const [bosa, savings] = sections;
  sendJson(context.res, 200, {
    member_id: memberId,
    from: wireOfIso(from),
    to: wireOfIso(to),
    bosa,
    savings,
  });
}

export const refuse = (status: number, code: string, detail: string) =>
  problem(status, `deposits.${code}`, detail);
const invalidBody = () => problem(400, 'validation_failed', 'Validation failed.');

function act(context: RouteContext, family: Family) {
  const access = requireContext(context);
  requireAuthority(access, [family.maintain]);
  requireTenantContext(access);
  const visibility = mutationVisibility(access, family.maintain);
  return { access, visibility, unseen: () => (visibility === 'all' ? notFound() : forbidden()) };
}

export function businessDay(state: RunState, access: AccessContext): string {
  const date = businessDateOf(state, access.organisation.id);
  if (date === null) throw refuse(409, 'business_date_missing', 'No business date.');
  return date;
}

/** `DepositAmounts.fits`: whole cents, zero included. */
export function fitting(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,17}(\.\d{1,6})?$/.test(value)) throw invalidBody();
  if (/\.\d\d\d*[1-9]/.test(value)) {
    throw refuse(422, 'amount_invalid', 'The amount has too many decimals.');
  }
  return value;
}

const INTEREST_ROUTES = ['DEPOSITS', 'SAVINGS', 'CASH', 'PAYABLE'] as const;
function interestRoute(value: unknown): FakeDepositAccount['interestRoute'] {
  if (value === null || value === undefined) return null;
  const route = INTEREST_ROUTES.find((each) => each === value);
  if (!route) throw invalidBody();
  return route;
}

/** `FamilyPolicy.problemWithDetails`: a child only for a child's savings, a goal only for those saving
 * towards one. */
function detailsOf(
  raw: unknown,
  type: FakeDepositProductType,
  today: string,
): Pick<FakeDepositAccount, 'name' | 'child' | 'target'> {
  const invalid = () => refuse(422, 'account_details_invalid', 'The details do not suit the type.');
  const day = (value: unknown) => {
    const iso = typeof value === 'string' ? isoOfWire(value) : null;
    if (iso === null) throw invalidBody();
    return iso;
  };
  const body = objectBody(raw ?? {}, ['name', 'child', 'target']);
  const child = body.child ? objectBody(body.child, ['name', 'born_on']) : null;
  const target = body.target ? objectBody(body.target, ['amount', 'target_on']) : null;
  if ((child !== null) !== (type === 'CHILDREN') || (target !== null && type !== 'TARGET')) {
    throw invalid();
  }
  const details = {
    name: typeof body.name === 'string' && body.name.trim() !== '' ? body.name.trim() : null,
    child: child && { name: String(child.name), bornOn: day(child.born_on) },
    target: target && { amount: fitting(target.amount), on: day(target.target_on) },
  };
  if ((details.child?.bornOn ?? '') > today) throw invalid();
  if (details.target && details.target.on <= today) throw invalid();
  return details;
}

/** The last one stated for a month counts, and is listed first. */
const plansOf = (state: RunState, accountId: string) =>
  (state.depositPlans ?? [])
    .filter((plan) => plan.accountId === accountId)
    .reverse()
    .sort((a, b) => b.from.localeCompare(a.from));

function agree(
  state: RunState,
  access: AccessContext,
  account: Pick<FakeDepositAccount, 'id'>,
  amount: string,
  from: string,
): FakeDepositPlan {
  const least = state.bylaws?.find(
    ({ status, effectiveFrom }) =>
      status === 'APPROVED' && effectiveFrom <= businessDay(state, access),
  )?.parameters.minimum_monthly_deposit;
  if (least && cents(amount) < cents(least.amount)) {
    throw refuse(422, 'plan_below_minimum', 'The monthly amount is below the by-laws.');
  }
  const plan: FakeDepositPlan = {
    id: randomUUID(),
    accountId: account.id,
    amount,
    from,
    createdAt: `${businessDay(state, access)}T09:00:00Z`,
    createdBy: access.claims.userId,
  };
  (state.depositPlans ??= []).push(plan);
  return plan;
}

const open =
  (family: Family) =>
  async (context: RouteContext): Promise<void> => {
    const { access, visibility, unseen } = act(context, family);
    const { state } = context;
    const raw = await readBody(context.req);
    const own = family === BOSA ? ['monthly_amount', 'interest_route'] : ['details'];
    const body = objectBody(raw, ['member_id', family.productParam, ...own]);
    sendIdempotent(
      context,
      raw,
      () => {
        const member = state.members?.find(
          ({ id, organisationId }) =>
            id === body.member_id && organisationId === access.organisation.id,
        );
        if (!member || !canSee(visibility, member.homeBranchId)) throw unseen();
        if (member.status !== 'ACTIVE') {
          throw refuse(409, 'member_not_eligible', 'The member is not active.');
        }
        const product = state.depositProducts?.find(
          ({ id, productType }) =>
            id === body[family.productParam] &&
            (productType === 'MEMBER_DEPOSIT') === (family === BOSA),
        );
        if (!product) throw refuse(422, 'product_unknown', 'No such product.');
        const today = businessDay(state, access);
        const details =
          family === BOSA
            ? { name: null, child: null, target: null }
            : detailsOf(body.details, product.productType, today);
        const monthly = body.monthly_amount ? fitting(body.monthly_amount) : null;
        const inForce = state.depositProductVersions?.some(
          ({ productId, status, terms, effectiveTo }) =>
            productId === product.id &&
            (status === 'APPROVED' || status === 'SUPERSEDED') &&
            terms.effectiveFrom <= today &&
            (effectiveTo === null || effectiveTo >= today),
        );
        if (!inForce) throw refuse(409, 'product_not_in_force', 'No terms are in force.');
        const accounts = (state.depositAccounts ??= []);
        const same = accounts.filter(
          ({ memberId, productId }) => memberId === member.id && productId === product.id,
        );
        if (family === BOSA && same.length > 0) {
          throw refuse(409, 'account_exists', 'The member has this account.');
        }
        const number = `${family === BOSA ? 'D' : 'S'}-${member.memberNumber ?? ''}-${product.code}`;
        const account: FakeDepositAccount = {
          id: randomUUID(),
          organisationId: access.organisation.id,
          accountNumber: same.length === 0 ? number : `${number}-${String(same.length + 1)}`,
          memberId: member.id,
          productId: product.id,
          branchId: member.homeBranchId,
          status: 'OPEN',
          openedOn: today,
          closedOn: null,
          heldAmount: '0.00',
          accruedInterest: '0.00',
          interestRoute: interestRoute(body.interest_route),
          ...details,
          lastMemberActivityOn: family === BOSA ? null : today,
          dormantSince: null,
          termRunning: false,
        };
        if (monthly !== null) agree(state, access, account, monthly, `${today.slice(0, 7)}-01`);
        accounts.push(account);
        return {
          id: account.id,
          account_number: account.accountNumber,
          member_id: account.memberId,
          status: account.status,
          row_version: 0,
        };
      },
      201,
    );
  };

/** Changes one account that is not closed, and answers it as the lists do. */
const change =
  (
    family: Family,
    fields: readonly string[],
    produce: (
      context: RouteContext,
      access: AccessContext,
      account: FakeDepositAccount,
      body: Record<string, unknown>,
    ) => unknown,
    status = 200,
  ) =>
  async (context: RouteContext): Promise<void> => {
    const { access, visibility, unseen } = act(context, family);
    const id = context.params.account_id ?? '';
    if (!UUID.test(id)) throw invalidParameter('account_id');
    const raw = await readBody(context.req);
    const body = objectBody(raw, fields);
    sendIdempotent(
      context,
      raw,
      () => {
        const account = seen(context, family, access.organisation.id, visibility).find(
          (candidate) => candidate.id === id,
        );
        if (!account) throw unseen();
        if (account.status === 'CLOSED') throw refuse(409, 'account_closed', 'It is closed.');
        return produce(context, access, account, body);
      },
      status,
    );
  };

const changed = (account: FakeDepositAccount) => ({
  id: account.id,
  account_number: account.accountNumber,
  member_id: account.memberId,
  status: account.status,
  row_version: 1,
});

const changeDetails = change(
  SAVINGS,
  ['name', 'child', 'target'],
  ({ state }, access, account, body) => {
    const { productType } = productOf(state, account);
    Object.assign(account, detailsOf(body, productType, businessDay(state, access)));
    return changed(account);
  },
);

const chooseRoute = change(BOSA, ['interest_route'], (_context, _access, account, body) => {
  account.interestRoute = interestRoute(body.interest_route);
  return changed(account);
});

const agreePlan = change(
  BOSA,
  ['monthly_amount', 'effective_from'],
  ({ state }, access, account, body) => {
    const amount = fitting(body.monthly_amount);
    const from = typeof body.effective_from === 'string' ? isoOfWire(body.effective_from) : null;
    if (from === null) throw invalidBody();
    const first = `${businessDay(state, access).slice(0, 7)}-01`;
    const last = `${String(Number(first.slice(0, 4)) + 1)}${first.slice(4)}`;
    if (!from.endsWith('-01') || from < first || from > last) {
      throw refuse(422, 'plan_start_invalid', 'It starts on the first of a month within a year.');
    }
    const plan = agree(state, access, account, amount, from);
    return { id: plan.id, bosa_account_id: account.id, effective_from: wireOfIso(plan.from) };
  },
  201,
);

function plans(context: RouteContext): void {
  const { account } = visibleAccount(context, BOSA);
  const page = pageOf(plansOf(context.state, account.id), context.query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((plan) => ({
      id: plan.id,
      monthly_amount: plan.amount,
      currency_code: productOf(context.state, account).currencyCode,
      effective_from: wireOfIso(plan.from),
      created_at: plan.createdAt,
      created_by: plan.createdBy,
    })),
  });
}

const routesOf = (family: Family): Route[] => {
  const base = `/api/v1/deposits/${family.slug}-accounts`;
  return [
    route('GET', base, list(family)),
    route('POST', base, open(family)),
    route('GET', `${base}/:account_id`, detail(family)),
    route('GET', `${base}/:account_id/movements`, movements(family)),
    route('GET', `${base}/:account_id/statement`, statement(family)),
  ];
};

export const depositAccountRoutes: Route[] = [
  ...routesOf(BOSA),
  ...routesOf(SAVINGS),
  route('PUT', '/api/v1/deposits/savings-accounts/:account_id/details', changeDetails),
  route('PUT', '/api/v1/deposits/bosa-accounts/:account_id/interest-route', chooseRoute),
  route('GET', '/api/v1/deposits/bosa-accounts/:account_id/contribution-plans', plans),
  route('POST', '/api/v1/deposits/bosa-accounts/:account_id/contribution-plans', agreePlan),
  route('GET', '/api/v1/deposits/member-statements/:member_id', memberStatement),
];
