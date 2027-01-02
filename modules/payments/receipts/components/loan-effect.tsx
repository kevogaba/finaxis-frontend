'use client';

import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import { readRepaymentOutlook } from '@/modules/lending/loans/outlook-actions';

/** Typing settles before the loan is asked. */
const SETTLED_MS = 500;

/** What a payment above what is due does to a loan, for the teller to tell the member. Says nothing
 * where the reader can't view the loan or the amount isn't one it takes. */
export function LoanEffect({
  loanId,
  name,
  amount,
}: {
  loanId: string;
  name: string;
  amount: string;
}) {
  const [read, setRead] = useState<{ amount: string; text: string | null } | null>(null);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      readRepaymentOutlook(loanId, amount).then(
        (text) => {
          if (current) setRead({ amount, text });
        },
        () => {
          // Only a help to the teller: the payment itself doesn't need it.
        },
      );
    }, SETTLED_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [loanId, amount]);
  return (
    <div aria-live="polite">
      {read?.amount === amount && read.text !== null && (
        <Alert severity="info">{`${name}: ${read.text}`}</Alert>
      )}
    </div>
  );
}
