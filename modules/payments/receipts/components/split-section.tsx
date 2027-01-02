'use client';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { MemberObligations } from '../receipt-contract';
import type { ObligationRow } from '../receipt-rules';
import {
  earlyRepayments,
  leftOver,
  loansPaidEarly,
  splitRows,
  type PaymentValues,
} from '../take-cash-form';
import { LoanEffect } from './loan-effect';
import { SplitTable } from './split-table';

/** The labels of the split's fields, while they are shown. */
export const splitLabels = (changed: boolean, rows: readonly ObligationRow[]) =>
  changed
    ? Object.fromEntries(rows.map(({ name }, index) => [`parts.${String(index)}.amount`, name]))
    : {};

/** What a member's payment pays, as the by-laws have it or as somebody changes it. */
export function SplitSection({
  form: { control, setValue },
  amount,
  read,
  rows,
  usual = true,
}: {
  form: UseFormReturn<PaymentValues>;
  amount: string;
  /** What the member can pay and what this amount would pay, as the platform just answered. */
  read: MemberObligations;
  /** The same obligations, in the same order, as the table names them. */
  rows: readonly ObligationRow[];
  /** Off where the by-laws pay nothing with it, so there is no usual split to go back to. */
  usual?: boolean;
}) {
  const [changed, parts] = useWatch({ control, name: ['changed', 'parts'] });
  return (
    <>
      <SplitTable
        control={control}
        rows={rows}
        amounts={parts.map((part) => part.amount)}
        changing={changed}
        total={amount}
        held={changed ? leftOver(amount, parts) : (read.plan?.held ?? '0')}
        currencyCode={read.currencyCode}
      />
      {!changed &&
        earlyRepayments(read).map(({ index, amount: early }) => (
          <Button
            key={index}
            variant="text"
            sx={{ justifySelf: 'start' }}
            onClick={() => {
              setValue('changed', true, { shouldDirty: true });
              setValue(`parts.${index}.amount`, early, { shouldDirty: true });
            }}
          >
            {`Repay ${rows[index]?.name ?? 'the loan'} early with what is left over`}
          </Button>
        ))}
      {rows.length > 0 && !changed && (
        <Button
          variant="text"
          sx={{ justifySelf: 'start' }}
          onClick={() => {
            setValue('changed', true, { shouldDirty: true });
          }}
        >
          Change the split
        </Button>
      )}
      {loansPaidEarly(read, parts).map(({ index, loanId, amount: paid }) => (
        <LoanEffect
          key={loanId}
          loanId={loanId}
          name={rows[index]?.name ?? 'The loan'}
          amount={paid}
        />
      ))}
      {changed && (
        <>
          <Alert severity="info" role="note">
            Type what the member asks for. Whatever you give to nothing is held for them.
          </Alert>
          {usual && (
            <Button
              variant="text"
              sx={{ justifySelf: 'start' }}
              onClick={() => {
                setValue('changed', false, { shouldDirty: true });
                setValue('parts', splitRows(read), { shouldValidate: true });
              }}
            >
              Go back to the usual split
            </Button>
          )}
        </>
      )}
    </>
  );
}
