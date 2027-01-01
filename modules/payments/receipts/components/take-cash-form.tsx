'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { AskApproval } from '../../teller-approvals/components/ask-approval';
import { MY_TILL_PATH } from '../../my-till/my-till-rules';
import { formatCash } from '../../tills/till-rules';
import { takeCash } from '../receipt-actions';
import type { MemberObligations } from '../receipt-contract';
import { takeCashPath, type ObligationRow } from '../receipt-rules';
import {
  PAYER_MAX,
  REFERENCE_MAX,
  splitRows,
  paymentSchema,
  wholeToLoan,
  type PaymentValues,
} from '../take-cash-form';
import { SplitSection, splitLabels } from './split-section';

const LABELS = { reference: 'Deposit slip number', payer: 'Paid by, if not the member' } as const;

/** What the cash pays, as the by-laws have it or as the teller changes it, and taking it. */
export function TakeCashForm({
  sessionId,
  memberId,
  amount,
  read,
  rows,
  approvalId,
  loanId,
  who,
  contextOrganisationId,
}: {
  sessionId: string;
  memberId: string;
  amount: string;
  /** What the member can pay and what this amount would pay, as the platform just answered. */
  read: MemberObligations;
  /** The same obligations, in the same order, as the table names them. */
  rows: readonly ObligationRow[];
  /** What lets the teller take more than their own limit. */
  approvalId?: string;
  /** The loan that all of it is for, when it was opened from one. */
  loanId?: string;
  /** The member, as a request for approval names them. */
  who: string;
  contextOrganisationId: string;
}) {
  const { currencyCode } = read;
  const schema = useMemo(
    () =>
      paymentSchema(
        currencyCode,
        amount,
        rows.map(({ accepts }) => accepts),
      ),
    [currencyCode, amount, rows],
  );
  const whole = loanId === undefined ? null : wholeToLoan(read, loanId, amount);
  const form = useForm<PaymentValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...{ reference: '', arrivedOn: '', payer: '', changed: whole !== null },
      parts: whole ?? splitRows(read),
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const changed = useWatch({ control, name: 'changed' });
  const state = useDraftForm(form, {
    action: takeCash,
    labels: {
      ...splitLabels(changed, rows),
      ...LABELS,
    },
    sent: { sessionId, memberId, currencyCode, amount, ...(approvalId && { approvalId }) },
    contextOrganisationId,
  });
  const total = formatCash(amount, currencyCode);
  return (
    <>
      {/* Beside the form, not in it: a dialog's submit would send the form too. */}
      {state.failure?.code === 'payments.authority_limit_exceeded' && (
        <AskApproval
          sessionId={sessionId}
          memberId={memberId}
          currencyCode={currencyCode}
          amount={amount}
          what={`${total} from ${who}`}
          contextOrganisationId={contextOrganisationId}
        />
      )}
      <DraftForm
        state={state}
        submitLabel={`Take ${total}`}
        cancelHref={MY_TILL_PATH}
        reloadHref={takeCashPath(memberId, amount, approvalId, loanId)}
      >
        <SplitSection form={form} amount={amount} read={read} rows={rows} />
        <DraftTextField
          control={control}
          name="reference"
          label={LABELS.reference}
          maxLength={REFERENCE_MAX}
          help="Optional. Only if the member filled in a slip."
        />
        <DraftTextField control={control} name="payer" label={LABELS.payer} maxLength={PAYER_MAX} />
      </DraftForm>
    </>
  );
}
