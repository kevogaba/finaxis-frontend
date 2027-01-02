'use server';

import { unstable_rethrow } from 'next/navigation';
import { UUID_PATTERN } from '@/lib/api/wire';
import { getLoanQuote } from '../products/loan-product-service';
import { eachTime } from '../products/loan-quote-rules';

const AMOUNT = /^\d{1,15}(\.\d{1,3})?$/;
const COUNT = /^[1-9]\d{0,3}$/;

/**
 * What one payment of such a loan would be, or `null` where the product has no such loan. It only
 * reads, and what the browser sent is checked before it goes into an address.
 */
export async function readPaymentEstimate(
  versionId: string,
  amount: string,
  instalments: string,
): Promise<string | null> {
  if (!UUID_PATTERN.test(versionId) || !AMOUNT.test(amount) || !COUNT.test(instalments)) {
    return null;
  }
  try {
    const quote = await getLoanQuote(versionId, {
      amount,
      instalments: Number(instalments),
      startsOn: null,
    });
    return eachTime(quote);
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}
