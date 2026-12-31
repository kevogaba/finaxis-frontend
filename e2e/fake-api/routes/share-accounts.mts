import { branchVisibility, canSee, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { pageOf, problem, sendJson, UUID } from '../http.mts';
import { wireOfIso } from '../ledger.mts';
import { openLedgerCursor, sealLedgerCursor } from '../report-cursor.mts';
import type { LedgerCursorScope } from '../report-cursor.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeShareAccount, FakeShareMovement, RunState } from '../state.mts';
import { invalidParameter } from './members.mts';
import { checkWindow, pageSizeOf, requiredWireDate } from './reports.mts';

/**
 * Members' share accounts, what moved them and their statement (platform #554 and #439,
 * `ShareAccountController` and `ShareStatementController`). Read where `share_account.view` is held:
 * a reader of some branches gets a 403 for an account elsewhere, an unknown one included.
 */

const VIEW = 'share_account.view';
const BASE = '/api/v1/share-accounts';
const STATUSES = ['OPEN', 'CLOSED'];

export const forbidden = () =>
  problem(403, 'forbidden', 'You are not permitted to perform this action.');

export function reader(context: RouteContext): {
  access: AccessContext;
  visibility: BranchVisibility;
} {
  const access = requireContext(context);
  requireTenantContext(access);
  const visibility = branchVisibility(access, VIEW);
  if (visibility !== 'all' && visibility.size === 0) {
    throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
  }
  return { access, visibility };
}

export const cents = (amount: string) => Math.round(Number(amount) * 100);
export const wireAmount = (units: number) => (units / 100).toFixed(2);

/** An account's movements, the oldest first. */
export const movementsOf = (state: RunState, accountId: string) =>
  (state.shareMovements ?? []).filter((movement) => movement.accountId === accountId).sort(byPlace);

const byPlace = (a: FakeShareMovement, b: FakeShareMovement) =>
  a.valueDate.localeCompare(b.valueDate) || a.id.localeCompare(b.id);

export const sumOf = (movements: readonly { amount: string }[]) =>
  movements.reduce((total, { amount }) => total + cents(amount), 0);

export function wireAccount(state: RunState, account: FakeShareAccount) {
  const product = state.shareProducts?.find(({ id }) => id === account.productId);
  const terms = state.shareProductVersions?.find(
    ({ productId, status }) => productId === account.productId && status === 'APPROVED',
  );
  const movements = movementsOf(state, account.id);
  const paid = sumOf(movements);
  const last = movements.at(-1);
  return {
    id: account.id,
    account_number: account.accountNumber,
    member_id: account.memberId,
    share_product_id: account.productId,
    product_code: product?.code,
    product_name: product?.name,
    share_class: product?.shareClass,
    branch_id: account.branchId,
    status: account.closedOn === null ? 'OPEN' : 'CLOSED',
    opened_on: wireOfIso(account.openedOn),
    closed_on: account.closedOn === null ? null : wireOfIso(account.closedOn),
    currency_code: product?.currencyCode,
    paid_amount: wireAmount(paid),
    full_shares: terms === undefined ? null : Math.floor(paid / cents(terms.parValue)),
    last_movement_on: last === undefined ? null : wireOfIso(last.valueDate),
    dividend_payout_route: account.payoutRoute,
  };
}

function list(context: RouteContext): void {
  const { access, visibility } = reader(context);
  const { query, state } = context;
  const idParam = (name: string) => {
    const value = query.get(name);
    if (value !== null && !UUID.test(value)) throw invalidParameter(name);
    return value;
  };
  const memberId = idParam('member_id');
  const productId = idParam('share_product_id');
  const branchId = idParam('branch_id');
  const status = query.get('status');
  if (status !== null && !STATUSES.includes(status)) throw invalidParameter('status');
  if (branchId !== null && !canSee(visibility, branchId)) throw forbidden();
  const rows = (state.shareAccounts ?? [])
    .filter(
      (account) =>
        account.organisationId === access.organisation.id &&
        canSee(visibility, account.branchId) &&
        (memberId === null || account.memberId === memberId) &&
        (productId === null || account.productId === productId) &&
        (branchId === null || account.branchId === branchId) &&
        (status === null || (account.closedOn === null) === (status === 'OPEN')),
    )
    .sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));
  const page = pageOf(rows, query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((account) => wireAccount(state, account)),
  });
}

export function visibleAccount(context: RouteContext) {
  const { access, visibility } = reader(context);
  const id = context.params.account_id ?? '';
  if (!UUID.test(id)) throw invalidParameter('share_account_id');
  const account = context.state.shareAccounts?.find(
    (candidate) =>
      candidate.id === id &&
      candidate.organisationId === access.organisation.id &&
      canSee(visibility, candidate.branchId),
  );
  if (!account) {
    throw visibility === 'all'
      ? problem(404, 'resource_not_found', 'The requested resource was not found.')
      : forbidden();
  }
  return { access, account };
}

export const reversalOf = (state: RunState, movement: FakeShareMovement) =>
  movementsOf(state, movement.accountId).find(
    ({ reversesMovementId }) => reversesMovementId === movement.id,
  );

export const wireMovement = (
  state: RunState,
  account: FakeShareAccount,
  movement: FakeShareMovement,
) => ({
  id: movement.id,
  share_account_id: account.id,
  movement_type: movement.type,
  amount: movement.amount,
  currency_code: wireAccount(state, account).currency_code,
  value_date: wireOfIso(movement.valueDate),
  source_reference: movement.sourceReference,
  journal_entry_id: movement.journalEntryId,
  reverses_movement_id: movement.reversesMovementId,
  reversed_by_movement_id: reversalOf(state, movement)?.id ?? null,
  reason: movement.reason,
  created_at: `${movement.valueDate}T09:00:00Z`,
  created_by: movement.createdBy,
});

function movements(context: RouteContext): void {
  const { account } = visibleAccount(context);
  const all = movementsOf(context.state, account.id);
  const page = pageOf([...all].reverse(), context.query);
  sendJson(context.res, 200, {
    ...page,
    items: page.items.map((movement) => wireMovement(context.state, account, movement)),
  });
}

/** What a statement walks: shares and deposits keep their movements alike. */
interface StatedMovement {
  id: string;
  /** Signed, with two decimals. */
  amount: string;
  /** ISO. */
  valueDate: string;
}

/**
 * One page of an account's statement (#439, `SubledgerStatementReader`). `all` are the account's
 * movements, the oldest first, and `posted` every account's in the order they were recorded.
 */
export function statementPage<Movement extends StatedMovement>(
  { query }: RouteContext,
  access: AccessContext,
  accountId: string,
  all: readonly Movement[],
  posted: readonly Movement[],
) {
  const from = requiredWireDate(query, 'from');
  const to = requiredWireDate(query, 'to');
  checkWindow(from, to);
  const size = pageSizeOf(query.get('size'));
  const cursor = query.get('cursor') ?? '';
  const scope: LedgerCursorScope = {
    organisationId: access.organisation.id,
    actorId: access.claims.userId,
    accountId,
    branchId: null,
    from,
    to,
  };
  let remaining = all.filter(({ valueDate }) => valueDate >= from && valueDate <= to);
  let running = sumOf(all.filter(({ valueDate }) => valueDate < from));
  if (cursor !== '') {
    const sealed = openLedgerCursor(cursor, scope);
    if (sealed === null) {
      throw problem(422, 'accounting.statement_cursor_invalid', 'The cursor is not valid.');
    }
    const after = ({ valueDate, id }: Movement) =>
      valueDate > sealed.afterDate || (valueDate === sealed.afterDate && id > sealed.afterLineId);
    // Something posted since the page was read, at or before where it ended.
    const late = posted.slice(sealed.recordedThrough);
    if (remaining.some((movement) => late.includes(movement) && !after(movement))) {
      throw problem(
        422,
        'accounting.statement_cursor_stale',
        'The account changed since the previous page; restart from the first page.',
      );
    }
    remaining = remaining.filter(after);
    running = cents(sealed.balance);
  }
  const page = remaining.slice(0, size);
  const opening = running;
  const lines = page.map((movement) => {
    running += cents(movement.amount);
    return { movement, balance: wireAmount(running) };
  });
  const last = page.at(-1);
  return {
    lines,
    window: {
      from: wireOfIso(from),
      to: wireOfIso(to),
      opening_balance: wireAmount(opening),
      closing_balance: wireAmount(running),
      next_cursor:
        remaining.length > size && last
          ? sealLedgerCursor({
              ...scope,
              afterDate: last.valueDate,
              afterLineId: last.id,
              balance: wireAmount(running),
              ownBalance: wireAmount(running),
              recordedThrough: posted.length,
            })
          : null,
    },
  };
}

function statement(context: RouteContext): void {
  const { state } = context;
  const { access, account } = visibleAccount(context);
  const { lines, window } = statementPage(
    context,
    access,
    account.id,
    movementsOf(state, account.id),
    state.shareMovements ?? [],
  );
  sendJson(context.res, 200, {
    share_account_id: account.id,
    account_number: account.accountNumber,
    member_id: account.memberId,
    currency_code: wireAccount(state, account).currency_code,
    ...window,
    items: lines.map(({ movement, balance }) => ({
      share_movement_id: movement.id,
      movement_type: movement.type,
      value_date: wireOfIso(movement.valueDate),
      amount: movement.amount,
      balance,
      journal_entry_id: movement.journalEntryId,
    })),
  });
}

export const shareAccountRoutes: Route[] = [
  route('GET', BASE, list),
  route('GET', `${BASE}/:account_id`, (context) => {
    const { account } = visibleAccount(context);
    sendJson(context.res, 200, wireAccount(context.state, account));
  }),
  route('GET', `${BASE}/:account_id/movements`, movements),
  route('GET', `${BASE}/:account_id/statement`, statement),
];
