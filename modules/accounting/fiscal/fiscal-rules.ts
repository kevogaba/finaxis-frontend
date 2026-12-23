import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { isSameUser, type SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { CloseRequest, FiscalPeriod, FiscalYear } from './fiscal-contract';

/** The actions a period record offers (contract C.1). */
export type PeriodAction = 'open' | 'close' | 'requestClose' | 'reopen' | 'lock';

/** The decisions a close request takes (contract C.1). */
export type RequestDecision = 'approve' | 'reject' | 'withdraw';

const PERIOD_ACTIONS: readonly PeriodAction[] = ['open', 'close', 'requestClose', 'reopen', 'lock'];

/** The mutation code the platform checks for each action, tenant-wide (contract C.1). */
export const PERIOD_ACTION_CODE: Record<PeriodAction, string> = {
  open: 'fiscal_period.open',
  close: 'fiscal_period.close',
  requestClose: 'fiscal_period.close',
  reopen: 'fiscal_period.reopen',
  lock: 'fiscal_period.lock',
};

/** The actions and decisions that carry a reason on the wire and in the dialog (contract C.2). */
export const REASON_REQUIRED: readonly (PeriodAction | RequestDecision)[] = [
  'close',
  'requestClose',
  'reopen',
  'lock',
  'reject',
];

/** The status each action needs. */
const STATUS_GATE: Record<PeriodAction, string> = {
  open: 'FUTURE',
  close: 'OPEN',
  requestClose: 'OPEN',
  reopen: 'CLOSED',
  lock: 'CLOSED',
};

/** Whether the holder holds the action's code and its view, tenant-wide, whatever the status. */
export function periodActionPermitted(holder: PermissionHolder, action: PeriodAction): boolean {
  return canAllTenantWide(holder, withViews([PERIOD_ACTION_CODE[action]]));
}

/**
 * The actions the holder can take on the period now, and so the only ones shown
 * (docs/ui-patterns.md): permitted, in the right status, not ruled out by the tenant's switch (`on`
 * leaves only Request close, `off` only Close period, `unknown` both) and, for a close, with no
 * request already pending.
 */
export function availablePeriodActions(
  holder: PermissionHolder,
  period: Pick<FiscalPeriod, 'status'>,
  pending: Pick<CloseRequest, 'status'> | null,
  switchState: SwitchState,
): PeriodAction[] {
  const requested = pending?.status === 'PENDING';
  return PERIOD_ACTIONS.filter((action) => {
    if (period.status !== STATUS_GATE[action] || !periodActionPermitted(holder, action)) {
      return false;
    }
    if (action === 'close') return switchState !== 'on' && !requested;
    if (action === 'requestClose') return switchState !== 'off' && !requested;
    return true;
  });
}

/**
 * The decisions the caller can take on a close request (R3): the requester withdraws it, anyone
 * else with `fiscal_period.close` tenant-wide approves or rejects it. An unknown caller (`null`) is
 * never treated as the requester; the platform's named refusals cover a stale page.
 */
export function availableRequestDecisions(
  holder: PermissionHolder,
  request: Pick<CloseRequest, 'status' | 'requestedBy'> | null,
  callerId: string | null,
): RequestDecision[] {
  if (request?.status !== 'PENDING' || !periodActionPermitted(holder, 'close')) return [];
  return isSameUser(request.requestedBy, callerId) ? ['withdraw'] : ['approve', 'reject'];
}

/** The header note for the requester, who has to wait for someone else. */
export const REQUESTER_WAITS =
  'You asked for this close, so someone else must approve or reject it.';

/**
 * Whether closing this period closes its fiscal year: the platform's own test, the period that ends
 * on the year's last day. A partly divided year has no such period yet.
 */
export function closesFiscalYear(
  period: Pick<FiscalPeriod, 'endDate'>,
  year: Pick<FiscalYear, 'endDate'>,
): boolean {
  return period.endDate === year.endDate;
}

/**
 * What the year record says about its year-end close: `closed` once every period is closed,
 * `preview` while the year is under way and fully divided, else nothing (its last period does not
 * exist yet, or no period has opened).
 */
export function yearEndState(status: FiscalYear['status']): 'closed' | 'preview' | 'hidden' {
  if (status.closed) return 'closed';
  const started = (status.periodsByStatus.FUTURE ?? 0) < status.periodCount;
  return status.fullyDivided && started ? 'preview' : 'hidden';
}

/** Whether the holder may create a fiscal year (`fiscal_period.open`, tenant-wide). */
export function canCreateFiscalYear(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews([PERIOD_ACTION_CODE.open]));
}

/** Whether the holder may append a period: `fiscal_period.open`, and the year still has room. */
export function canAddPeriod(
  holder: PermissionHolder,
  year: { status: Pick<FiscalYear['status'], 'fullyDivided'> },
): boolean {
  return !year.status.fullyDivided && canCreateFiscalYear(holder);
}
