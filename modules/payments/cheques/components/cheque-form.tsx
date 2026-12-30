'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { withLimits } from '../../accounts/components/settings-fields';
import type { Choices } from '../../accounts/settlement-account-service';
import { recordCheque } from '../cheque-actions';
import { chequeSchema, CODE_MAX, DRAWER_MAX, type ChequeValues } from '../cheque-form';
import { CHEQUES_PATH, recordChequePath } from '../cheque-rules';

/** A cheque a member hands in, as it is printed, and the bank account it is paid into. */
export function ChequeForm({
  memberId,
  accounts,
  currencyCode,
  today,
  contextOrganisationId,
}: {
  memberId: string;
  accounts: Choices;
  currencyCode: string;
  /** Today's business date, `yyyy-mm-dd`. */
  today: string;
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => chequeSchema(currencyCode, today), [currencyCode, today]);
  const form = useForm<ChequeValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...{ amount: '', chequeNumber: '', bankCode: '', chequeDate: '', drawer: '' },
      // Nothing to choose where there is one.
      accounts: accounts.options.length === 1 ? (accounts.options[0]?.value ?? '') : '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = {
    amount: `Amount (${currencyCode})`,
    ...{ chequeNumber: 'Cheque number', bankCode: 'Bank code', chequeDate: 'Date on the cheque' },
    ...{ drawer: 'Drawn by', accounts: 'Paid into' },
  } as const;
  const state = useDraftForm(form, {
    action: recordCheque,
    labels,
    sent: { memberId, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Record the cheque"
      cancelHref={CHEQUES_PATH}
      reloadHref={recordChequePath(memberId)}
    >
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
      />
      <DraftTextField
        control={control}
        name="chequeNumber"
        label={labels.chequeNumber}
        required
        maxLength={CODE_MAX * 2}
      />
      <DraftTextField
        control={control}
        name="bankCode"
        label={labels.bankCode}
        required
        maxLength={CODE_MAX * 2}
        help="The code of the bank it is drawn on, as printed at the foot of the cheque."
      />
      <DraftTextField
        control={control}
        name="chequeDate"
        label={labels.chequeDate}
        type="date"
        required
      />
      <DraftTextField
        control={control}
        name="drawer"
        label={labels.drawer}
        maxLength={DRAWER_MAX}
        help="Optional. Whose cheque it is, when it isn’t the member’s own."
      />
      <DraftPicker
        control={control}
        name="accounts"
        label={labels.accounts}
        required
        options={accounts.options}
        help={withLimits('Your bank account you take it to.', accounts, 'accounts')}
      />
    </DraftForm>
  );
}
