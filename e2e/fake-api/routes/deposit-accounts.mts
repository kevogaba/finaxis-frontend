import { branchVisibility, canSee, requireContext, requireTenantContext } from '../access.mts';
import type { BranchVisibility } from '../access.mts';
import { pageOf, problem, sendJson, UUID } from '../http.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeDepositAccount, FakeDepositMovement, RunState } from '../state.mts';
import { invalidParameter } from './members.mts';
import { requiredWireDate } from './reports.mts';
import { cents, forbidden, statementPage, sumOf, wireAmount } from './share-accounts.mts';

/**
 * Members' deposit and savings accounts, what moved them and their statements (platform #588 and #594,
 * `BosaAccountController`, `SavingsAccountController` and the statements' controllers). Each family is
 * read where its own `view` code is held, and neither finds the other's accounts.
 */

interface Family {
  slug: 'bosa' | 'savings';
  view: string;
  productParam: string;
  statuses: readonly FakeDepositAccount['status'][];
}
const BOSA: Family = {
  slug: 'bosa',
  view: 'bosa_deposit.view',
  productParam: 'bosa_product_id',
  statuses: ['OPEN', 'FROZEN', 'CLOSED'],
};
const SAVINGS: Family = {
  slug: 'savings',
  view: 'savings.view',
  productParam: 'savings_product_id',
  statuses: ['OPEN', 'FROZEN', 'DORMANT', 'CLOSED'],
};

const notFound = () => problem(404, 'resource_not_found', 'The requested resource was not found.');

const productOf = (state: RunState, account: FakeDepositAccount) => {
  const product = state.depositProducts?.find(({ id }) => id === account.productId);
  if (!product) throw new Error(`No product of account ${account.accountNumber}`);
  return product;
};

const isOf = (state: RunState, family: Family, account: FakeDepositAccount) =>
  (productOf(state, account).productType === 'MEMBER_DEPOSIT') === (family === BOSA);

/** An account's movements, the oldest first. */
const movementsOf = (state: RunState, accountId: string) =>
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

function reader(context: RouteContext, family: Family) {
  const read = visibilityOf(context, family);
  if (seesNothing(read.visibility)) {
    throw problem(403, 'forbidden', `Missing permission: ${family.view}.`);
  }
  return read;
}

const seen = (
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

function visibleAccount(context: RouteContext, family: Family) {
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

const routesOf = (family: Family): Route[] => {
  const base = `/api/v1/deposits/${family.slug}-accounts`;
  return [
    route('GET', base, list(family)),
    route('GET', `${base}/:account_id`, detail(family)),
    route('GET', `${base}/:account_id/movements`, movements(family)),
    route('GET', `${base}/:account_id/statement`, statement(family)),
  ];
};

export const depositAccountRoutes: Route[] = [
  ...routesOf(BOSA),
  ...routesOf(SAVINGS),
  route('GET', '/api/v1/deposits/member-statements/:member_id', memberStatement),
];
