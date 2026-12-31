'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import { toWireDate } from '@/lib/accounting/wire-date';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { PREFERRED } from '@/modules/payments/payouts/pay-back-form';
import { accountPath } from '../../accounts/deposit-account-rules';
import { SIGNERS_LABEL } from '../../components/signers-field';
import { formatMoney } from '../../products/deposit-product-rules';
import { takeMoneyOut } from '../withdrawal-actions';
import type { WithdrawalOutlook } from '../withdrawal-contract';
import { daysAfter, leftAfter, needsNotice, takeOutPath } from '../withdrawal-rules';
import { withdrawalFormSchema, type WithdrawalValues } from '../withdrawal-schemas';
import type { Signer } from '../withdrawal-service';
import { CHANNEL_LABEL, PaymentFields } from './payment-fields';

interface WithdrawalFormProps {
  accountId: string;
  outlook: WithdrawalOutlook;
  signers: readonly Signer[];
  contextOrganisationId: string;
}

/** Takes money out of a savings account. Above the by-laws' amount it records a notice instead. */
export function WithdrawalForm({
  accountId,
  outlook,
  signers,
  contextOrganisationId,
}: WithdrawalFormProps) {
  const { currencyCode, noticeAbove, noticeDays, requiredSignatories } = outlook;
  const schema = useMemo(() => withdrawalFormSchema(outlook), [outlook]);
  const form = useForm<WithdrawalValues>({
    resolver: zodResolver(schema),
    defaultValues: { amount: '', channel: PREFERRED, signedBy: [] },
  });
  const { control } = form;
  useUnsavedForm(control);
  const amount = useWatch({ control, name: 'amount' }).trim();
  const notice = /^\d+(\.\d+)?$/.test(amount) && needsNotice(outlook, amount);
  const left = leftAfter(amount, outlook);
  const labels = {
    amount: `Amount (${currencyCode})`,
    ...(notice
      ? {}
      : {
          channel: CHANNEL_LABEL,
          ...(requiredSignatories !== null && { signedBy: SIGNERS_LABEL }),
        }),
  };
  const state = useDraftForm(form, {
    action: takeMoneyOut,
    labels,
    sent: { accountId, act: notice ? 'withdrawal-notices' : 'withdrawals' },
    contextOrganisationId,
  });
  const from = toWireDate(daysAfter(fromWireDate(outlook.asOf), noticeDays ?? 0));
  return (
    <DraftForm
      state={state}
      submitLabel={notice ? 'Give notice' : 'Take money out'}
      cancelHref={accountPath('savings', accountId)}
      reloadHref={takeOutPath(accountId)}
    >
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help={
          noticeAbove === null
            ? undefined
            : `Above ${formatMoney(noticeAbove, currencyCode)} the member must give notice first.`
        }
      />
      {notice ? (
        <Alert severity="warning" role="note">
          This needs {noticeDays === 1 ? '1 day' : `${String(noticeDays)} days`} of notice. It can
          be paid from {formatBusinessDate(from, 'short')}. No money is held for it until then.
        </Alert>
      ) : (
        <>
          <PaymentFields
            control={control}
            names={{ channel: 'channel', signedBy: 'signedBy' }}
            signers={signers}
            required={requiredSignatories}
          />
          <Alert severity="info" role="note">
            {left !== null && (
              <>
                {formatMoney(left, currencyCode)} stays in the account
                {outlook.charge === null
                  ? ''
                  : ` after a charge of ${formatMoney(outlook.charge, currencyCode)}`}
                .{' '}
              </>
            )}
            The money leaves the account now. If the payment fails, it comes back.
          </Alert>
        </>
      )}
    </DraftForm>
  );
}
