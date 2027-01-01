import { formatBusinessDate } from '@/lib/format';
import { formatAmount, trimToMinorUnit } from '@/lib/accounting/money';
import type { UserListQuery } from '../users/user-query';
import type { AuthorityOperationClass, AuthoritySubjectType } from './authority-limit-contract';

/** The act a limit governs, named for a reviewer. */
export const ACT_LABELS: Record<AuthorityOperationClass, string> = {
  JOURNAL_APPROVE: 'Approve journals',
  JOURNAL_REVERSE: 'Reverse journals',
  CASH_TRANSFER: 'Approve cash between tills, vaults and banks',
  TELLER_RECEIPT: 'Take cash at a till',
  TELLER_PAYOUT: 'Pay cash at a till',
  LOAN_APPROVE: 'Approve loans',
  LOAN_WAIVE: 'Waive part of a loan',
};

export const SUBJECT_TYPE_LABELS: Record<AuthoritySubjectType, string> = {
  ROLE: 'Role',
  USER: 'User',
};

/**
 * A limit amount in its currency, with the currency's minor unit (`KES 250,000.00`). The platform
 * stores six decimals; the zeros past the minor unit carry no value, and nothing rounds.
 */
export function formatLimitAmount(amount: string, currencyCode: string): string {
  return formatAmount(trimToMinorUnit(amount, currencyCode), currencyCode, 'en-GB', 'code');
}

/** An open-ended window reads as Open; a closed one as its last day. */
export function endLabel(effectiveTo: string | null): string {
  return effectiveTo === null ? 'Open' : formatBusinessDate(effectiveTo, 'short');
}

/** A subject's name when it could be read, else its id: the wire carries ids only. */
export function subjectLabel(name: string | null, id: string): string {
  return name ?? id;
}

/** One page of the picker options (roles and people), as the propose form reads them. */
export const PICKER_PAGE_SIZE = 100;

/** The people picker's read: ACTIVE members, by display name ascending, one page of 100. */
export const PICKER_PEOPLE_QUERY: UserListQuery = {
  membershipStatus: 'ACTIVE',
  sort: { by: 'displayName', dir: 'ASC' },
  page: 0,
  size: PICKER_PAGE_SIZE,
};

/**
 * Said under a picker that holds only its first page: the count the platform reports, so the form
 * never implies the list is complete. Null when every match is offered.
 */
export function pickerNote(noun: 'role' | 'person', total: number, shown: number): string | null {
  if (total <= shown) return null;
  const plural = noun === 'role' ? 'roles' : 'people';
  return `Only the first ${shown} active ${plural} by name are offered here; the list holds ${total}.`;
}
