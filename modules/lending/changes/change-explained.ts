import type { ActionResult } from '@/lib/api/action-result';
import { explainAll } from '@/modules/members/applications/draft-input';
import { explainPayout } from '../agreements/agreement-explained';

/** The refusals of a payout that read differently where no money is paid out. */
const STARTING = [
  [
    'lending.payer_approved_loan',
    'You were the last to approve this change, so somebody else has to start the new payments. No setting changes this.',
  ],
  [
    'lending.payer_is_interested',
    'You are the applicant, somebody who signs for them, or related to them, so somebody else has to start the new payments.',
  ],
  [
    'lending.application_wrong_kind',
    'This application is for money, so it is paid out. There are no new payments to start.',
  ],
  [
    'lending.amount_below_what_is_owed',
    'More is owed on the loan now than was approved. Withdraw the application and write a new one for more.',
  ],
] as const;

export const explainStart = (result: ActionResult): ActionResult =>
  explainAll(explainPayout(result), STARTING);
