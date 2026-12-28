import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import type { StatusTone } from '@/components/data-display/status-chip';
import {
  isMaker,
  isSameUser,
  makerGate,
  type SwitchState,
} from '@/modules/administration/approvals/maker-checker';
import type { DayOverride, OverrideStatus } from './override-contract';

export const BUSINESS_DATE_PATH = '/admin/business-date';
export const OVERRIDES_PATH = `${BUSINESS_DATE_PATH}/overrides`;
export const overridePath = (id: string) => `${OVERRIDES_PATH}/${id}`;

export const OVERRIDE_LABELS: Record<OverrideStatus, string> = {
  PENDING: 'To approve',
  APPROVED: 'Approved',
  USED: 'Day ended',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};
export const OVERRIDE_TONES: Record<OverrideStatus, StatusTone> = {
  PENDING: 'info',
  APPROVED: 'success',
  USED: 'default',
  REJECTED: 'error',
  WITHDRAWN: 'default',
};

export type OverrideAct = 'approve' | 'reject' | 'withdraw';

export const asksToEndDay = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['cob.start']));
const decidesOverrides = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['business_date.override']));

interface Caller {
  userId: string;
  holder: PermissionHolder;
  /** The institution's second-person setting for these requests. */
  secondPerson: SwitchState;
}

/** What the caller can do to a request. `day` is the open business date, `null` when none is open: a
 * request for a day that is over is never approved. */
export function overrideActs(
  { status, date, proposedBy }: DayOverride,
  day: string | null,
  { userId, holder, secondPerson }: Caller,
): { acts: OverrideAct[]; note?: string } {
  if (status !== 'PENDING') return { acts: [] };
  const own = isMaker([proposedBy], userId);
  const decides = decidesOverrides(holder);
  const gate = makerGate({ makerIds: [proposedBy], callerId: userId, switchState: secondPerson });
  const approves = decides && date === day && gate !== 'blocked';
  const acts: OverrideAct[] = approves ? ['approve'] : [];
  if (decides && !own) acts.push('reject');
  if (own && asksToEndDay(holder)) acts.push('withdraw');
  if (date !== day && acts.length > 0) {
    return { acts, note: 'This day is no longer the open business date, so it can’t be approved.' };
  }
  if (own && approves && gate === 'allowed-self-approval') {
    return {
      acts,
      note: 'You asked for this. Your institution lets you approve it yourself, and records it as a high-severity event.',
    };
  }
  if (own && !approves && acts.length > 0) {
    return { acts, note: 'You asked for this, so someone else must approve it.' };
  }
  return { acts };
}

/**
 * Whether the open day may end now, as the platform decides it: nothing fails (`free`), or an approved
 * request covers all that fails (`authorised`), which whoever approved it can't use themselves
 * (`operator`). Otherwise somebody has asked (`waiting`) or nobody has (`blocked`).
 */
export type DayGate =
  | { kind: 'free' | 'blocked' }
  | { kind: 'authorised' | 'operator' | 'waiting'; override: DayOverride };

export function dayGate(
  failing: readonly string[],
  overrides: readonly DayOverride[],
  day: string,
  caller: Pick<Caller, 'userId' | 'secondPerson'>,
): DayGate {
  if (failing.length === 0) return { kind: 'free' };
  const today = overrides.filter(({ date }) => date === day);
  const covering = today.filter(
    ({ status, failedChecks }) =>
      (status === 'APPROVED' || status === 'USED') &&
      failing.every((code) => failedChecks.includes(code)),
  );
  const usable = covering.find(
    ({ decidedBy }) => caller.secondPerson !== 'on' || !isSameUser(decidedBy, caller.userId),
  );
  if (usable) return { kind: 'authorised', override: usable };
  const [own] = covering;
  if (own) return { kind: 'operator', override: own };
  const waiting = today.find(({ status }) => status === 'PENDING');
  return waiting ? { kind: 'waiting', override: waiting } : { kind: 'blocked' };
}
