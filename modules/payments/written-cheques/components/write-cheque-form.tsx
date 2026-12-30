'use client';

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
import { CODE_MAX } from '../../cheques/cheque-form';
import { payoutPath } from '../../payouts/payout-rules';
import { writeCheque } from '../written-cheque-actions';
import { writeChequeSchema, type WriteChequeValues } from '../written-cheque-form';
import { writeChequePath } from '../written-cheque-rules';

const LABELS = { accountId: 'Written on', chequeNumber: 'Cheque number' } as const;

/** The cheque that pays an approved payout: which account, and the number printed on it. */
export function WriteChequeForm({
  payoutId,
  accounts,
  contextOrganisationId,
}: {
  payoutId: string;
  accounts: Choices;
  contextOrganisationId: string;
}) {
  const form = useForm<WriteChequeValues>({
    resolver: zodResolver(writeChequeSchema),
    defaultValues: {
      chequeNumber: '',
      // Nothing to choose where there is one.
      accountId: accounts.options.length === 1 ? (accounts.options[0]?.value ?? '') : '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: writeCheque,
    labels: LABELS,
    sent: { payoutId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Record the cheque"
      cancelHref={payoutPath(payoutId)}
      reloadHref={writeChequePath(payoutId)}
    >
      <DraftPicker
        control={control}
        name="accountId"
        label={LABELS.accountId}
        required
        options={accounts.options}
        help={withLimits('The bank account the cheque is drawn on.', accounts, 'accounts')}
      />
      <DraftTextField
        control={control}
        name="chequeNumber"
        label={LABELS.chequeNumber}
        required
        maxLength={CODE_MAX * 2}
        help="As it is printed on the cheque. Each number is used once."
      />
    </DraftForm>
  );
}
