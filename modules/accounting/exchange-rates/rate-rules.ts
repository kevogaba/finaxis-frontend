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

/** `USD daily rate for Fri, 4 Sep 2026`. */
export function rateTitle(rate: Pick<ExchangeRate, 'currencyCode' | 'rateType' | 'rateDate'>) {
  const type = labelFor(EXCHANGE_RATE_TYPES, rate.rateType).toLowerCase();
  return `${rate.currencyCode} ${type} rate for ${formatBusinessDate(rate.rateDate, 'short')}`;
}

/** A decision a record offers; `reason` says why it is blocked, and is null when it isn't. */
export interface DecisionOffer<Kind extends string = 'approve' | 'reject' | 'withdraw'> {
  kind: Kind;
  reason: string | null;
}

const PROPOSER_BLOCK = 'You proposed this rate, so someone else must approve or reject it.';

/** Only a pending rate takes a decision: a second person's approve or reject, its proposer's
 * withdraw. An act the caller has no permission for is left out. */
export function rateDecisionOffers(
  rate: Pick<ExchangeRate, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
): DecisionOffer[] {
  if (rate.status !== 'PENDING') return [];
  const isProposer = isSameUser(rate.proposedBy, callerId);
  const reason = isProposer ? PROPOSER_BLOCK : null;
  return [
    ...(canApproveRates(holder)
      ? [
          { kind: 'approve' as const, reason },
          { kind: 'reject' as const, reason },
        ]
      : []),
    ...(isProposer && canProposeRates(holder) ? [{ kind: 'withdraw' as const, reason: null }] : []),
  ];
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
  return `${rateText(rate)} becomes the ${rateTitle(rate)}. ${replaces} An approved rate can't be revoked, only replaced by a correction.`;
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
