'use server';

import { unstable_rethrow } from 'next/navigation';
import { UUID_PATTERN } from '@/lib/api/wire';
import { outlookText } from './loan-rules';
import { getRepaymentOutlook } from './loan-service';

const AMOUNT = /^\d{1,15}(\.\d{1,6})?$/;

/**
 * What paying this much would do to a loan, in words, or `null` where that can't be told: a teller may
 * not view loans. It only reads, and what the browser sent is checked before it goes into an address.
 */
export async function readRepaymentOutlook(loanId: string, amount: string): Promise<string | null> {
  if (!UUID_PATTERN.test(loanId) || !AMOUNT.test(amount)) return null;
  try {
    return outlookText(await getRepaymentOutlook(loanId, amount));
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}
