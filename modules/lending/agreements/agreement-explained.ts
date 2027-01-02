import type { ActionResult } from '@/lib/api/action-result';
import { DOCUMENTS_EXPLAINED } from '@/modules/members/applications/documents-explained';
import { explainAll, type Explained } from '@/modules/members/applications/draft-input';
import { explainApplication } from '../applications/application-explained';
import { PAYER_BARS } from './agreement-rules';

const SIGNING: readonly Explained[] = [
  [
    'lending.offer_expired',
    'The last day to agree to this offer has passed. The member has to apply again.',
  ],
  [
    'lending.acceptance_method_not_allowed',
    'The rules of this loan don’t allow a signed paper. Ask your administrator to check the product.',
  ],
  [
    'lending.signatories_invalid',
    'The people ticked can’t sign for this member, or there are too few of them.',
    { signed_by: 'Tick who signed.', signedBy: 'Tick who signed.' },
  ],
  [
    'lending.security_not_met',
    'There is no longer enough security for this loan. Nothing was saved. The member has to add to their deposits before they can agree.',
  ],
  [
    'lending.security_provider_missing',
    'This loan needs guarantors or property, which can’t be confirmed in the system yet.',
  ],
];

/** Why nothing can be paid out, or why it was refused. */
const PAYING: readonly Explained[] = [
  ['lending.payer_approved_loan', PAYER_BARS.APPROVED_LAST],
  ['lending.payer_is_interested', PAYER_BARS.INTERESTED],
  [
    'lending.payout_amount_invalid',
    'This amount can’t be paid out. It has to be more than the charges kept back from it, and no more than is left.',
  ],
  ['lending.tranches_not_allowed', 'This loan is paid out all at once.'],
  ['lending.loan_fully_paid_out', 'All of this loan has been paid out.'],
  [
    'lending.loan_not_active',
    'This loan no longer runs, so no further part of it can be paid out.',
  ],
  [
    'lending.loan_instalment_overdue',
    'A payment of this loan is overdue. The next part can be paid out once it is settled.',
  ],
  ['lending.loan_no_instalment_left', 'This loan has no payment left to add another part to.'],
  [
    'lending.payout_mapping_invalid',
    'The accounts of this loan product don’t lead to this way of paying. Choose another way, or ask your administrator to check the product’s mapping set.',
  ],
  [
    'lending.application_wrong_kind',
    'This application changes the plan of a running loan, so there is nothing to pay out.',
  ],
  [
    'lending.refinance_amount_too_low',
    'The loan no longer covers its charges and what clears the earlier one today. Withdraw the application and write a new one for more.',
  ],
  [
    'lending.savings_unavailable',
    'The member has no open savings account that can take the money of this loan. Choose another way.',
  ],
  [
    'lending.appraisal_failed',
    'The member no longer passes a check that the law asks for, so the loan can’t be paid out.',
  ],
  [
    'lending.core_capital_missing',
    'The institution’s core capital has to be stated and approved first, under Insiders and capital.',
  ],
];

export const explainSigning = (result: ActionResult): ActionResult =>
  explainAll(explainAll(explainApplication(result), DOCUMENTS_EXPLAINED), SIGNING);
export const explainPayout = (result: ActionResult): ActionResult =>
  explainAll(explainApplication(result), PAYING);

/** What a page says when the platform won't say what a payout would do. */
export const payoutRefusal = (code: string | null): string | null =>
  PAYING.find(([known]) => known === code)?.[1] ??
  (code === 'lending.member_not_eligible'
    ? 'The member can’t be paid a loan now. They may be suspended or leaving, or their identity papers may be out of date. Open the member to see why.'
    : null);
