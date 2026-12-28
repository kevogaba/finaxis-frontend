import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { DAY_END_CARRY_FORWARD } from '../payments-permissions';
import type { Carried, CarriedKind, CarriedSubject } from './carry-contract';

export const CARRIED_PATH = '/payments/carried-forward';
export const CARRIED_API = '/api/v1/day-end-carry-forwards';

/** Whether the holder may let a day end without something, with a reason. */
export const carriesForward = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([DAY_END_CARRY_FORWARD]));

/** The reason given for `subject`, among those of one day. */
export const carriedFor = (carried: readonly Carried[], { kind, id }: CarriedSubject) =>
  carried.find(({ subject }) => subject.kind === kind && subject.id === id);

const SUBJECT_FIELDS: Record<CarriedKind, string> = {
  STATEMENT: 'settlement_account_id',
  UNIDENTIFIED: 'suspense_item_id',
  DIFFERENCE: 'reconciliation_exception_id',
};

/** The body of the request: exactly one subject, and the reason. */
export const carryBody = ({ kind, id }: CarriedSubject, reason: string) => ({
  [SUBJECT_FIELDS[kind]]: id,
  reason,
});
