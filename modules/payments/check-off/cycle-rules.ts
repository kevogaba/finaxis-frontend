import { withViews } from '@/auth/permission-views';
import {
  canAllTenantWide,
  canAnywhere,
  canTenantWide,
  type PermissionHolder,
} from '@/auth/permissions';
import type { StatusTone } from '@/components/data-display/status-chip';
import { fromWireDate } from '@/lib/accounting/wire-date';
import type { SelectOption } from '@/lib/countries';
import { formatBusinessDate } from '@/lib/format';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import type { Figure } from '../my-till/my-till-rules';
import { CHECKOFF_PREPARE, viewsSettlementAccounts } from '../payments-permissions';
import { LAST_DAY } from '../receipts/receive-form';
import { formatCash } from '../tills/till-rules';
import type { Cycle, CycleStatus, Exclusion, ListFailure } from './cycle-contract';

export const CHECK_OFF_PATH = '/payments/check-off';
export const NEW_CYCLE_PATH = `${CHECK_OFF_PATH}/new`;
export const cyclePath = (cycleId: string) => `${CHECK_OFF_PATH}/${cycleId}`;
export const makeListPath = (cycleId: string) => `${cyclePath(cycleId)}/list`;
export const listFilePath = (cycleId: string) => `/api/tenant/check-off/${cycleId}/file`;

export const CYCLE_STATUS_LABELS: Record<CycleStatus, string> = {
  OPEN: 'No list yet',
  BUILDING: 'Making the list',
  SCHEDULED: 'Waiting for the payment',
  REMITTED: 'Crediting members',
  RECONCILED: 'Members credited',
  CLOSED: 'Closed',
};
export const CYCLE_TONES: Record<CycleStatus, StatusTone> = {
  OPEN: 'warning',
  BUILDING: 'info',
  SCHEDULED: 'info',
  REMITTED: 'info',
  RECONCILED: 'success',
  CLOSED: 'default',
};

export const EXCLUSION_LABELS: Record<Exclusion, string> = {
  LEFT_EMPLOYER: 'Left the employer',
  NOT_ACTIVE: 'Not an active member',
  NO_PAYROLL_NUMBER: 'We have no payroll number',
};

/** Why there is no list, and what to do about it. */
export const FAILURES: Record<ListFailure, string> = {
  NOTHING_EXPECTED:
    'Nobody who works there and has a payroll number owes anything, so there is nothing to deduct. See who was left out, and why.',
  NOT_ENCODABLE:
    'The characters this layout allows can’t write the name of a member. Make the list again with a layout in UTF-8.',
  TOO_MANY_MEMBERS: 'The employer has more members than one file takes.',
};

/** Checked tenant-wide: an employer's staff belong to every branch. */
export const preparesCheckOff = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([CHECKOFF_PREPARE]));
/** Making a list takes a layout, which is read with the bank accounts. */
export const makesLists = (holder: PermissionHolder): boolean =>
  preparesCheckOff(holder) && viewsSettlementAccounts(holder);
/** Starting a month also takes the employer, and the business date that says which months may start. */
export const startsMonths = (holder: PermissionHolder): boolean =>
  makesLists(holder) &&
  canAnywhere(holder, EMPLOYER_VIEW) &&
  canTenantWide(holder, 'business_date.view');

const MONTH = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const nameOf = (iso: string) => MONTH.format(new Date(`${iso}T00:00:00Z`));
/** Such as "December 2026", for the wire's first day of it. */
export const monthOf = (period: string): string => nameOf(fromWireDate(period));

/** The months the platform opens on `today` (`yyyy-mm-dd`): this one and the next. */
export function openableMonths(today: string): SelectOption[] {
  const first = `${today.slice(0, 7)}-01`;
  const next = new Date(`${first}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return [first, next.toISOString().slice(0, 10)].map((value) => ({ value, label: nameOf(value) }));
}

/** Whether the month that starts on the wire's `period` is before the month of `today`, or on or past
 * its last day. `today` is `yyyy-mm-dd`. */
export function monthProgress(period: string, today: string): { past: boolean; ends: boolean } {
  const start = fromWireDate(period);
  const last = new Date(`${start}T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return {
    past: start.slice(0, 7) < today.slice(0, 7),
    ends: last.toISOString().slice(0, 10) <= today,
  };
}

export type CycleAct = 'make' | 'remake' | 'close';

/** What this person can do with the month. A list is made again until the employer answers it; the month
 * is closed from its last day. */
export function cycleActs(
  { status, period }: Pick<Cycle, 'status' | 'period'>,
  today: string,
  holder: PermissionHolder,
): CycleAct[] {
  // Without today's date nobody can say whether the month is over.
  if (!preparesCheckOff(holder) || today === LAST_DAY) return [];
  const { past, ends } = monthProgress(period, today);
  const acts: CycleAct[] = [];
  const lists = makesLists(holder) && !past;
  if (status === 'OPEN' && lists) acts.push('make');
  if (status === 'SCHEDULED' && lists) acts.push('remake');
  if (ends && status !== 'BUILDING' && status !== 'CLOSED') acts.push('close');
  return acts;
}

/** Whether the list can be downloaded: closing the month destroys its file. */
export const downloadsList = (
  { status, list }: Pick<Cycle, 'status' | 'list'>,
  holder: PermissionHolder,
): boolean =>
  preparesCheckOff(holder) && list !== null && status !== 'BUILDING' && status !== 'CLOSED';

/** The list in a few figures. */
export function listFigures(cycle: Cycle): Figure[] {
  const { list, currencyCode, asOf } = cycle;
  if (list === null) return [];
  return [
    {
      id: 'asked',
      label: 'Asked for',
      amount: formatCash(list.amount, currencyCode),
      caption: asOf === null ? '' : `What members owed on ${formatBusinessDate(asOf, 'short')}`,
    },
    {
      id: 'lines',
      label: 'Lines',
      amount: list.lineCount.toLocaleString('en'),
      caption: 'One for each thing a member pays; the file has one for each member',
    },
    {
      id: 'left-out',
      label: 'Left out',
      amount: list.excludedCount.toLocaleString('en'),
      caption:
        list.excludedCount === 0
          ? 'Everyone is on it'
          : 'They work there, or did, but aren’t on it',
    },
  ];
}
