import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { isSameUser, type SwitchState } from '@/modules/administration/approvals/maker-checker';
import type { CloseRequest, FiscalPeriod, FiscalYear } from './fiscal-contract';

/** The actions a period record offers (contract C.1). */
export type PeriodAction = 'open' | 'close' | 'requestClose' | 'reopen' | 'lock';

/** The decisions a close request takes (contract C.1). */
export type RequestDecision = 'approve' | 'reject' | 'withdraw';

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

const PERMISSION_REASON = "Your role doesn't allow this.";
const LOCKED_REASON = 'This period is locked for good.';
const PENDING_REASON = 'A close request is waiting for a decision.';

/** The status each action needs, and the sentence shown when the period is not in it. */
const STATUS_GATE: Record<PeriodAction, { status: string; reason: string }> = {
  open: { status: 'FUTURE', reason: 'Only a future period can be opened.' },
  close: { status: 'OPEN', reason: 'Only an open period can be closed.' },
  requestClose: { status: 'OPEN', reason: 'Only an open period can be closed.' },
  reopen: { status: 'CLOSED', reason: 'Only a closed period can be reopened.' },
  lock: { status: 'CLOSED', reason: 'Only a closed period can be locked.' },
};

/** Whether the holder holds the action's code and its view, tenant-wide, whatever the status. */
export function periodActionPermitted(holder: PermissionHolder, action: PeriodAction): boolean {
  return canAllTenantWide(holder, withViews([PERIOD_ACTION_CODE[action]]));
}

/**
 * Whether a period action is offered at all (R1): the holder may take it, and the tenant's switch
 * does not rule it out. `on` leaves only Request close; `off` only Close period; `unknown` both.
 */
export function periodActionVisible(
  holder: PermissionHolder,
  action: PeriodAction,
  switchState: SwitchState,
): boolean {
  if (!periodActionPermitted(holder, action)) return false;
  if (action === 'close' && switchState === 'on') return false;
  if (action === 'requestClose' && switchState === 'off') return false;
  return true;
}

/**
 * Whether the holder may run `action` on `period` now: the locked sentence, then the status gate,
 * then a pending close request (close and request close only), then the code (R10). A disabled
 * action is shown with its reason, not hidden.
 */
export function periodActionState(
  holder: PermissionHolder,
  period: Pick<FiscalPeriod, 'status'>,
  action: PeriodAction,
  pending: Pick<CloseRequest, 'status'> | null,
): { allowed: boolean; reason?: string } {
  if (period.status === 'LOCKED') return { allowed: false, reason: LOCKED_REASON };
  const gate = STATUS_GATE[action];
  if (period.status !== gate.status) return { allowed: false, reason: gate.reason };
  if ((action === 'close' || action === 'requestClose') && pending?.status === 'PENDING') {
    return { allowed: false, reason: PENDING_REASON };
  }
  if (!periodActionPermitted(holder, action)) return { allowed: false, reason: PERMISSION_REASON };
  return { allowed: true };
}

/**
 * Whether the holder may decide a close request: `fiscal_period.close` with its view, tenant-wide.
 */
export function requestDecisionPermitted(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews([PERIOD_ACTION_CODE.close]));
}

/**
 * Whether a decision on a close request is open to the caller (R3): the request is still pending,
 * an approve or reject is not the requester's own, a withdraw is the requester's own, and the
 * holder has `fiscal_period.close` tenant-wide. The platform's named refusals stay in case the page
 * is stale; `callerId` null means the caller's id is unknown, so no request is treated as theirs.
 */
export function requestDecisionState(
  holder: PermissionHolder,
  request: Pick<CloseRequest, 'status' | 'requestedBy'>,
  decision: RequestDecision,
  callerId: string | null,
): { allowed: boolean; reason?: string } {
  if (request.status !== 'PENDING') {
    return { allowed: false, reason: 'This request has already been decided.' };
  }
  const isRequester = isSameUser(request.requestedBy, callerId);
  if (decision !== 'withdraw' && isRequester) {
    return {
      allowed: false,
      reason: 'You asked for this close. A different person must decide it.',
    };
  }
  if (decision === 'withdraw' && !isRequester) {
    return {
      allowed: false,
      reason: 'Only the person who asked for this close can withdraw it.',
    };
  }
  if (!requestDecisionPermitted(holder)) return { allowed: false, reason: PERMISSION_REASON };
  return { allowed: true };
}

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

/** Whether the holder may append a period to a year (`fiscal_period.open`), and the year has a slot. */
export function canAddPeriod(
  holder: PermissionHolder,
  year: { status: Pick<FiscalYear['status'], 'fullyDivided'> },
): { allowed: boolean; reason?: string } {
  if (year.status.fullyDivided) {
    return { allowed: false, reason: 'This year is already divided into periods.' };
  }
  if (!canCreateFiscalYear(holder)) return { allowed: false, reason: PERMISSION_REASON };
  return { allowed: true };
}
