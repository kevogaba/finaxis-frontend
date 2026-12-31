import type { Explained } from '@/modules/members/applications/draft-input';

/** Why a batch's detail can't be changed, whatever it is the detail of. */
export const detailRefusals = (subject: string): readonly Explained[] => [
  [
    'accounting.opening_batch_not_the_maker',
    `Only the person who created this draft can change ${subject}.`,
  ],
  [
    'accounting.opening_batch_not_editable',
    "These opening balances are no longer a draft, so they can't be changed. Reload the page.",
  ],
  [
    'accounting.opening_batch_not_found',
    'These opening balances no longer exist. Go back to the opening balances list.',
  ],
  ['accounting.posting_retries_exhausted', "The ledger was busy. Try again; it's safe to retry."],
  ['request_body_too_large', 'This file is too large. Split it into several files.'],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Reload the page to see it.',
  ],
];
