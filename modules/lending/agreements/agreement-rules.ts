import { withViews } from '@/auth/permission-views';
import { canActAtBranch, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts, sumAmounts } from '@/lib/accounting/money';
import { businessDateDay, isoToBusinessDate } from '@/lib/business-date';
import { formatBusinessDate } from '@/lib/format';
import type { RuleItem } from '@/lib/rule-changes';
import type { Application, ApplicationStatus } from '../applications/application-contract';
import { applicationPath, capturesAt } from '../applications/application-rules';
import type { LoanKind, LoanPayout, LoanPayoutChannel } from '../loans/loan-contract';
import { reschedules } from '../loans/loan-rules';
import type { LoanOffer } from '../products/loan-product-contract';
import {
  chargeValue,
  FREQUENCY_LABELS,
  formatMoney,
  LATE_LABELS,
  METHOD_LABELS,
  orderLabel,
  penaltyValue,
  percent,
  PREPAYMENT_LABELS,
  SECURITY_LABELS,
} from '../products/loan-product-rules';
import { eachTime } from '../products/loan-quote-rules';
import type { PayoutOutlook } from './agreement-contract';

export const DISBURSE = 'loan.disburse';

export const offerPath = (applicationId: string) => `${applicationPath(applicationId)}/offer`;
export const signPath = (applicationId: string) => `${applicationPath(applicationId)}/sign`;
export const payOutPath = (applicationId: string) => `${applicationPath(applicationId)}/pay-out`;

/** Whether an offer was ever made on it in the round it is in. */
export const hasOffer = ({ offerExpiresOn }: Pick<Application, 'offerExpiresOn'>): boolean =>
  offerExpiresOn !== null;

type Held = Pick<Application, 'status' | 'branchId'>;
type Agreed = Pick<Application, 'status' | 'branchId' | 'kind'>;

/** Whether this person records that the member signed. Nothing is posted, so the selected branch only
 * has to give the permission. */
export const recordsSigning = ({ status, branchId }: Held, holder: PermissionHolder): boolean =>
  status === 'OFFERED' && capturesAt(holder, branchId);

const PAYS: readonly ApplicationStatus[] = ['ACCEPTED', 'DISBURSED'];
/** Whether this person pays loans of the application's branch out. Somebody who agreed to this loan
 * last, or has an interest in it, still can't: only the platform knows who. */
export const paysAt = ({ status, branchId, kind }: Agreed, holder: PermissionHolder): boolean =>
  PAYS.includes(status) && !reschedules(kind) && disburses(holder, branchId);
/** The same for new payments of a running loan, which start once. */
export const startsAt = ({ status, branchId, kind }: Agreed, holder: PermissionHolder): boolean =>
  status === 'ACCEPTED' && reschedules(kind) && disburses(holder, branchId);
const disburses = (holder: PermissionHolder, branchId: string): boolean =>
  withViews([DISBURSE]).every((code) => canActAtBranch(holder, code, branchId));

/** The start of the offer's digest, short enough to compare by eye. */
export const offerCode = ({ digest }: Pick<LoanOffer, 'digest'>): string =>
  `${digest.slice(0, 4)} ${digest.slice(4, 8)}`.toUpperCase();

const day = (date: string) => formatBusinessDate(date, 'short');

/** What the member agrees to, in the words of the agreement. */
export function agreementItems(
  offer: LoanOffer,
  productName: string,
  kind: LoanKind = 'NEW',
): RuleItem[] {
  const sameLoan = reschedules(kind);
  const { quote } = offer;
  const money = (amount: string) => formatMoney(amount, quote.currencyCode);
  const count = quote.schedule.length;
  const first = quote.schedule[0];
  return [
    ...(sameLoan
      ? [
          { label: 'Loan', value: `The ${productName} you have, with other payments` },
          {
            label: 'You repay, of the loan',
            value: `What is left, at most ${money(quote.amount)}`,
          },
        ]
      : [{ label: 'Loan', value: `${money(quote.amount)}, ${productName}` }]),
    {
      label: 'Interest',
      value: `${percent(offer.annualRate)} a year. ${METHOD_LABELS[offer.method]}.`,
    },
    ...quote.charges.map(({ name, amount, timing }) => ({
      label: name,
      value: `${money(amount)}. ${CHARGE_WORDS[timing]}.`,
    })),
    {
      label: 'You receive',
      value: sameLoan
        ? 'Nothing. Only the payments change.'
        : kind === 'NEW'
          ? money(quote.netPayout)
          : `${money(quote.netPayout)}, less what clears your earlier loan on that day`,
    },
    {
      label: 'You pay',
      value: [
        `${count} ${count === 1 ? 'time' : 'times'}, ${FREQUENCY_LABELS[offer.frequency].toLowerCase()}: ${eachTime(quote)}.`,
        ...(first
          ? [
              `The first is due on ${day(first.dueOn)} if ${sameLoan ? 'the new payments start' : 'the money is paid out'} on the day of this offer.`,
            ]
          : []),
      ].join(' '),
    },
    { label: 'You pay in all', value: money(quote.totalPayable) },
    { label: 'Cost a year, with charges', value: percent(quote.yearlyCost) },
    {
      label: 'If you pay late',
      value: `${LATE_LABELS[offer.lateInterest]}. Penalty: ${lowerFirst(penaltyValue(offer, quote.currencyCode))}.`,
    },
    { label: 'If you pay early', value: `${PREPAYMENT_LABELS[offer.prepayment]}.` },
    ...offer.payoffCharges.map((charge) => ({
      label: charge.name,
      value: `${chargeValue(charge, quote.currencyCode)}.`,
    })),
    { label: 'A payment covers', value: `First ${orderLabel(offer.allocationOrder)}.` },
    ...(offer.security.length === 0
      ? []
      : [
          {
            label: 'Security',
            value: offer.security
              .map(
                ({ kind, coverPercent }) =>
                  `${SECURITY_LABELS[kind]}: ${percent(coverPercent)} of the loan`,
              )
              .join('. ')
              .concat('.'),
          },
        ]),
  ];
}
const CHARGE_WORDS = {
  DEDUCTED: 'Kept back from what you receive',
  CAPITALISED: 'Added to the loan',
  PERIODIC: 'Paid with every instalment',
  AT_PAYOFF: 'Paid when you clear the loan early',
} as const;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** What a person decides between. Cash isn't among them (owner decision, 2026-12-31). */
export const PAYOUT_WAYS: readonly { value: LoanPayoutChannel; label: string; help: string }[] = [
  {
    value: 'SAVINGS',
    label: 'Into their savings',
    help: 'They have it at once, and can take it out at the till.',
  },
  {
    value: 'BANK',
    label: 'To their bank account',
    help: 'It waits in Payouts until a payment file is sent to the bank.',
  },
  {
    value: 'MOBILE_MONEY',
    label: 'By mobile money',
    help: 'It waits in Payouts until a payment file is sent to the provider.',
  },
  { value: 'CHEQUE', label: 'By cheque', help: 'The cheque is then written in Payments.' },
];

/** What is paid out and what is kept back of it, in the order it is worked out. `today` is an ISO
 * date. */
export function payoutItems(outlook: PayoutOutlook, today: string | null): RuleItem[] {
  const now = businessDateDay(isoToBusinessDate(today ?? '') ?? '') ?? 0;
  const next = outlook.dueOn.find((date) => (businessDateDay(date) ?? 0) > now);
  const money = (amount: string) => formatMoney(amount, outlook.currencyCode);
  const some = (amount: string) => compareAmounts(amount, '0') > 0;
  return [
    { label: 'Paid out now', value: money(outlook.amount) },
    ...outlook.charges.map(({ name, amount, timing }) => ({
      label: name,
      value: `${money(amount)}, ${timing === 'CAPITALISED' ? 'added to the loan' : 'kept back'}`,
    })),
    ...(some(outlook.cleared)
      ? [{ label: 'Clears the earlier loan', value: money(outlook.cleared) }]
      : []),
    { label: 'The member gets', value: money(outlook.net) },
    ...(next === undefined ? [] : [{ label: 'Next payment due', value: day(next) }]),
  ];
}

export const PAYER_BARS: Record<NonNullable<PayoutOutlook['payerBar']>, string> = {
  APPROVED_LAST:
    'You were the last to approve this loan, so somebody else has to pay it out. No setting changes this.',
  INTERESTED:
    'You are the applicant, somebody who signs for them, or related to them, so somebody else has to pay this loan out.',
};

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
/** What is wrong with paying `amount` out of what is left, or null. */
export function partProblem(amount: string, available: string): string | null {
  if (!AMOUNT.test(amount) || compareAmounts(amount, '0') <= 0) {
    return 'Enter an amount, such as 25000.';
  }
  return compareAmounts(amount, available) > 0
    ? 'This is more than is left of the approved amount.'
    : null;
}

/** What the next payout would be called, or null when all of the approved amount is paid out. */
export function payLabel(
  { status, approvedAmount }: Pick<Application, 'status' | 'approvedAmount'>,
  payouts: readonly Pick<LoanPayout, 'cameBack' | 'amount'>[] | null,
): string | null {
  if (status === 'ACCEPTED') return 'Pay out';
  if (status !== 'DISBURSED' || payouts === null || approvedAmount === null) return null;
  const paid = sumAmounts(payouts.filter(({ cameBack }) => !cameBack).map(({ amount }) => amount));
  return compareAmounts(paid, approvedAmount) < 0 ? 'Pay the next part' : null;
}

/** What signing does to the member's deposits, or null when they don't cover the loan. */
export function keptBackText({ security }: Pick<LoanOffer, 'security'>): string | null {
  const own = security.find(({ kind }) => kind === 'DEPOSITS');
  return own
    ? `Once this is saved, deposits of the member that cover ${percent(own.coverPercent)} of the loan are kept back. They are freed as the loan is paid.`
    : null;
}

/** What to say when money paid out came back and the loan was undone, or null. Its deposits stay kept
 * back, because the member still agreed. */
export function returnedNote(
  { status }: Pick<Application, 'status'>,
  payouts: readonly Pick<LoanPayout, 'cameBack' | 'returnedOn'>[],
): string | null {
  const last = payouts.find(({ cameBack }) => cameBack);
  if (status !== 'ACCEPTED' || !last) return null;
  return `The money was sent back${last.returnedOn === null ? '' : ` on ${day(last.returnedOn)}`}. The loan was undone and nothing is owed. Pay it out another way, or withdraw the application.`;
}
