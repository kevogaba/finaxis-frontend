import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { trimTrailingZeros } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { toQueryString } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import { EXCHANGE_RATE_TYPES, labelFor } from '../reference-data';
import type { ExchangeRate } from './rate-contract';

export const RATES_PATH = '/accounting/exchange-rates';

/** The platform checks every rate and tolerance route tenant-wide. */
export const canReadRates = (holder: PermissionHolder) =>
  canTenantWide(holder, 'exchange_rate.view');
export const canProposeRates = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['exchange_rate.propose']));
export const canApproveRates = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['exchange_rate.approve']));

/** `129.5 KES per 1 USD`: the value as sent, less trailing zeros, and always its direction. */
export function rateText(
  rate: Pick<ExchangeRate, 'rate' | 'currencyCode' | 'functionalCurrencyCode'>,
): string {
  return `${trimTrailingZeros(rate.rate)} ${rate.functionalCurrencyCode} per 1 ${rate.currencyCode}`;
}

/** `USD daily rate for 4 Sep 2026`. */
export function rateTitle(rate: Pick<ExchangeRate, 'currencyCode' | 'rateType' | 'rateDate'>) {
  const type = labelFor(EXCHANGE_RATE_TYPES, rate.rateType).toLowerCase();
  return `${rate.currencyCode} ${type} rate for ${formatBusinessDate(rate.rateDate, 'short')}`;
}

/** The decisions open to the reader now, and why the next step isn't theirs when they are the blocker. */
export interface OpenDecisions<Kind extends string> {
  open: Kind[];
  note?: string;
}

export type RateDecision = 'approve' | 'reject' | 'withdraw';

/**
 * A pending request's decisions: a second person approves or rejects, its proposer withdraws. An act
 * the reader has no permission for is left out, and so is the note when they have none at all.
 */
export function pendingDecisions(input: {
  isProposer: boolean;
  mayApprove: boolean;
  mayPropose: boolean;
  /** Told to a proposer. */
  note: string;
}): OpenDecisions<RateDecision> {
  if (!input.isProposer) return { open: input.mayApprove ? ['approve', 'reject'] : [] };
  return {
    open: input.mayPropose ? ['withdraw'] : [],
    note: input.mayPropose || input.mayApprove ? input.note : undefined,
  };
}

export type ExchangeRateDecision = RateDecision | 'revoke';

/**
 * What the reader may decide on a rate: a pending one takes a decision, and the one in force is
 * revoked by someone other than the person who approved it.
 */
export function openRateDecisions(
  rate: Pick<ExchangeRate, 'status' | 'proposedBy' | 'decidedBy'>,
  callerId: string,
  holder: PermissionHolder,
): OpenDecisions<ExchangeRateDecision> {
  if (rate.status === 'APPROVED') {
    if (!canApproveRates(holder)) return { open: [] };
    return rate.decidedBy !== null && isSameUser(rate.decidedBy, callerId)
      ? { open: [], note: 'You approved this rate, so someone else must revoke it.' }
      : { open: ['revoke'] };
  }
  if (rate.status !== 'PENDING') return { open: [] };
  return pendingDecisions({
    isProposer: isSameUser(rate.proposedBy, callerId),
    mayApprove: canApproveRates(holder),
    mayPropose: canProposeRates(holder),
    note: 'You proposed this rate, so someone else must approve or reject it.',
  });
}

/** The approved rate for the same currency, type and day; `known: false` when it couldn't be read. */
export type RateInForce = { known: true; rate: ExchangeRate | null } | { known: false };

/** What approving does, naming the rate it replaces when there is one. */
export function approveRateDescription(rate: ExchangeRate, inForce: RateInForce): string {
  const replaces = !inForce.known
    ? 'If that day already has an approved rate, this one replaces it.'
    : inForce.rate === null
      ? 'There is no approved rate for that day yet.'
      : `It replaces the approved rate of ${rateText(inForce.rate)}, which is then marked superseded.`;
  return `${rateText(rate)} becomes the ${rateTitle(rate)}. ${replaces}`;
}

/** What revoking does. */
export function revokeRateDescription(
  rate: Pick<ExchangeRate, 'currencyCode' | 'rateType' | 'rateDate'>,
): string {
  const closing =
    rate.rateType === 'CLOSING'
      ? " The period can't close until another closing rate is approved."
      : '';
  return `The ${rateTitle(rate)} is no longer used, and nothing takes its place. Posted journals keep the rate they used.${closing}`;
}

/** The proposal form with a correction's currency, type and day filled in. */
export function proposeCorrectionHref(
  rate: Pick<ExchangeRate, 'currencyCode' | 'rateType' | 'rateDate'>,
): string {
  return `${RATES_PATH}/new${toQueryString({
    currency: rate.currencyCode,
    type: rate.rateType,
    date: fromWireDate(rate.rateDate),
  })}`;
}

/** The list, narrowed to one currency, type and day: a rate and everything that replaced it. */
export function ratesForDayHref(
  rate: Pick<ExchangeRate, 'currencyCode' | 'rateType' | 'rateDate'>,
): string {
  const day = fromWireDate(rate.rateDate);
  return `${RATES_PATH}${toQueryString({
    currency: rate.currencyCode,
    type: rate.rateType,
    from: day,
    to: day,
  })}`;
}

/** Who acted. The API sends ids only, so a name the caller may not read is "Another member". */
export function personLabel(
  userId: string,
  callerId: string,
  names: ReadonlyMap<string, string>,
): string {
  if (isSameUser(userId, callerId)) return 'You';
  return names.get(userId) ?? 'Another member';
}
