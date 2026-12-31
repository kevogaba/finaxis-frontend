'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { DraftForm, DraftSelect } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { AskApproval } from '../../teller-approvals/components/ask-approval';
import { formatCash } from '../../tills/till-rules';
import { payCash } from '../cash-out-actions';
import { IDENTITY_OPTIONS, payCashSchema, type PayCashValues } from '../cash-out-form';
import { PAY_CASH_PATH, payCashPath } from '../cash-out-rules';

/** Giving a member their money, once the teller saw who they are. */
export function PayCashForm({
  sessionId,
  payoutId,
  memberId,
  amount,
  currencyCode,
  approvalId,
  aboveLimit = false,
  who,
  contextOrganisationId,
}: {
  sessionId: string;
  payoutId: string;
  memberId: string;
  amount: string;
  currencyCode: string;
  /** What lets the teller pay more than their own limit. */
  approvalId?: string;
  /** Whether the platform just said that this is above the teller's limit. */
  aboveLimit?: boolean;
  /** The member, as a request for approval names them. */
  who: string;
  contextOrganisationId: string;
}) {
  const form = useForm<PayCashValues>({
    resolver: zodResolver(payCashSchema),
    defaultValues: { identity: '' },
  });
  const state = useDraftForm(form, {
    action: payCash,
    labels: { identity: 'Identity seen' },
    sent: { sessionId, payoutId, ...(approvalId && { approvalId }) },
    contextOrganisationId,
  });
  const total = formatCash(amount, currencyCode);
  return (
    <>
      {/* Beside the form, not in it: a dialog's submit would send the form too. */}
      {(aboveLimit || state.failure?.code === 'payments.authority_limit_exceeded') && (
        <AskApproval
          sessionId={sessionId}
          payoutId={payoutId}
          memberId={memberId}
          currencyCode={currencyCode}
          amount={amount}
          what={`${total} to ${who}`}
          contextOrganisationId={contextOrganisationId}
        />
      )}
      <DraftForm
        state={state}
        submitLabel={`Pay ${total}`}
        cancelHref={PAY_CASH_PATH}
        reloadHref={payCashPath(payoutId, approvalId)}
      >
        <DraftSelect
          control={form.control}
          name="identity"
          label="Identity seen"
          required
          options={IDENTITY_OPTIONS}
          help="Compare it with the member’s record. This reminds you, and it isn’t recorded."
        />
      </DraftForm>
    </>
  );
}
