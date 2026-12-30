import { formatAmount } from '@/lib/accounting/money';
import { setupProblem } from '../applications/readiness-rules';
import type { AdmissionFee } from './fee-contract';

const amountOf = ({ amount, currencyCode }: AdmissionFee): string =>
  amount !== null && currencyCode !== null ? formatAmount(amount, currencyCode) : 'an amount';

/** The first reason that can be said in words, for a fee nobody can read or post. */
const reasonOf = (problems: readonly string[]) =>
  problems.map(setupProblem).find((reason) => reason !== null) ??
  "the institution's set-up isn't finished";

/** A member's entrance fee, in a line of their record. */
export function feeSummary(fee: AdmissionFee): string {
  switch (fee.state) {
    case 'NONE':
      return 'None';
    case 'DUE':
      return `${amountOf(fee)}, posted to the accounts at admission`;
    case 'POSTED':
      return `${amountOf(fee)}, posted to the accounts`;
    default:
      return `Not known: ${reasonOf(fee.problems)}`;
  }
}

const BLOCKS: Readonly<Record<string, string>> = {
  'member.admission_branch_not_selected':
    'To admit this applicant, choose their home branch at the top of the page.',
  'member.payment_reference_missing':
    'This applicant can’t be admitted: the proof of payment has no payment reference. Withdraw the application and start it again with one.',
  'member.admission_fee_currency':
    'This applicant can’t be admitted: the entrance fee in the by-laws is not in the institution’s own currency. Ask your administrator to correct it.',
  // The institution takes fees out of money it already received (platform #583).
  'member.admission_fee_not_held':
    'This applicant can’t be admitted yet: their entrance fee hasn’t been received. Record it under Payments, and it is held for them until they are admitted.',
  'member.admission_fee_not_cleared':
    'This applicant can’t be admitted yet: the entrance fee’s posting rule doesn’t take the money from the account for money received. Ask whoever keeps the accounts to change it.',
};

/** What the platform would refuse the admission for, or `null`. */
export function admissionBlock({ problems }: AdmissionFee): string | null {
  const [first] = problems;
  if (first === undefined) return null;
  return (
    BLOCKS[first] ??
    `This applicant can’t be admitted yet: ${reasonOf(problems)}. Ask your administrator to put that right.`
  );
}

/** What an admission posts, for who is about to admit; `null` when the fee couldn't be read. */
export function feeSentence(fee: AdmissionFee | null): string {
  if (fee?.state === 'NONE') return 'No entrance fee is charged.';
  return fee?.state === 'DUE'
    ? `The entrance fee of ${amountOf(fee)} is posted to the accounts at the same time.`
    : 'An entrance fee in the by-laws is posted to the accounts at the same time.';
}

/** The payment was already used for somebody else, perhaps: nothing stops the admission. */
export function feeWarning(fee: AdmissionFee): string | null {
  if (!fee.warnings.includes('PAYMENT_REFERENCE_ALREADY_USED')) return null;
  const others = fee.otherMembersWithReference;
  return `${others} other ${others === 1 ? 'member or application has' : 'members or applications have'} the same payment reference. Make sure the payment was made for this applicant.`;
}
