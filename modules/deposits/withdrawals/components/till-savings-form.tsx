'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { IDENTITY_OPTIONS } from '@/modules/payments/cash-out/cash-out-form';
import { memberSavingsPath } from '@/modules/payments/cash-out/cash-out-rules';
import { MY_TILL_PATH } from '@/modules/payments/my-till/my-till-rules';
import { SIGNERS_LABEL, SignersField } from '../../components/signers-field';
import { formatMoney } from '../../products/deposit-product-rules';
import type { TillAccount } from '../till-savings-rules';
import { tillSavingsSchema, type TillSavingsValues } from '../till-savings-schemas';
import { takeOutAtTill } from '../withdrawal-actions';
import { needsNotice, whatStays, withdrawalRefusals } from '../withdrawal-rules';
import type { Signer } from '../withdrawal-service';

/** Savings a member takes out at the counter: they leave the account and the till in one go. */
export function TillSavingsForm({
  sessionId,
  memberId,
  cashInTill,
  currencyCode,
  accounts,
  signers,
  contextOrganisationId,
}: {
  sessionId: string;
  memberId: string;
  cashInTill: string;
  currencyCode: string;
  accounts: readonly TillAccount[];
  signers: readonly Signer[];
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => tillSavingsSchema(accounts, cashInTill), [accounts, cashInTill]);
  const [only] = accounts;
  const form = useForm<TillSavingsValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      accountId: accounts.length === 1 && only ? only.id : '',
      ...{ amount: '', signedBy: [], identity: '' },
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const [accountId, typed] = useWatch({ control, name: ['accountId', 'amount'] });
  const amount = typed.trim();
  const outlook = accounts.find(({ id }) => id === accountId)?.outlook;
  const refusals = outlook ? withdrawalRefusals(outlook.refusals) : [];
  const required = outlook?.requiredSignatories ?? null;
  const stays = outlook && refusals.length === 0 ? whatStays(amount, outlook) : null;
  const labels = {
    accountId: 'From',
    amount: `Amount (${currencyCode})`,
    ...(required !== null && { signedBy: SIGNERS_LABEL }),
    identity: 'Identity seen',
  };
  const state = useDraftForm(form, {
    action: takeOutAtTill,
    labels,
    sent: { sessionId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel={stays === null ? 'Take out and pay' : `Pay ${formatMoney(amount, currencyCode)}`}
      cancelHref={MY_TILL_PATH}
      reloadHref={memberSavingsPath(memberId)}
    >
      <DraftSelect
        control={control}
        name="accountId"
        label={labels.accountId}
        required
        options={accounts.map(({ id, label }) => ({ value: id, label }))}
      />
      {refusals.length > 0 && (
        <Alert severity="warning" role="note">
          Nothing can be taken out of this account now. {refusals.join(' ')}
        </Alert>
      )}
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help={
          outlook && refusals.length === 0
            ? `No more than ${formatMoney(outlook.maximum, currencyCode)}.${
                outlook.noticeAbove === null || !needsNotice(outlook, outlook.maximum)
                  ? ''
                  : ` Above ${formatMoney(outlook.noticeAbove, currencyCode)} the member must give notice first.`
              }`
            : undefined
        }
      />
      {stays !== null && (
        <Alert severity="info" role="note">
          {stays}
        </Alert>
      )}
      {required !== null && (
        <SignersField control={control} name="signedBy" signers={signers} required={required} />
      )}
      <DraftSelect
        control={control}
        name="identity"
        label={labels.identity}
        required
        options={IDENTITY_OPTIONS}
        help="Compare it with the member’s record. This reminds you, and it isn’t recorded."
      />
    </DraftForm>
  );
}
