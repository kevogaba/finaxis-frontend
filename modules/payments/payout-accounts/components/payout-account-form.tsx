'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftPhoneField,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { memberPaymentsPath } from '../../held/held-rules';
import { proposePayoutAccount } from '../payout-account-actions';
import { PAYOUT_ACCOUNT_CHANNELS } from '../payout-account-contract';
import {
  BANK_CODE_MAX,
  HOLDER_MAX,
  NUMBER_MAX,
  PAYOUT_ACCOUNT_DEFAULTS,
  payoutAccountFormSchema,
  type PayoutAccountValues,
} from '../payout-account-form';
import { CHANNEL_NAMES, newPayoutAccountPath } from '../payout-account-rules';

const LABELS: Record<keyof PayoutAccountValues, string> = {
  channel: 'How the member is paid',
  holderName: 'Name on the account',
  number: 'Account number',
  bankCode: 'Bank code',
  branchCode: 'Branch code',
  phone: 'Phone number',
  preferred: 'Use this one first',
};
const BANK_FIELDS = ['channel', 'holderName', 'number', 'bankCode', 'branchCode'] as const;
const PHONE_FIELDS = ['channel', 'holderName', 'phone'] as const;

/** Where a member is paid, which waits for a second person. */
export function PayoutAccountForm({
  memberId,
  country,
  contextOrganisationId,
}: {
  memberId: string;
  /** The institution's country, or `''`. */
  country: string;
  contextOrganisationId: string;
}) {
  const form = useForm<PayoutAccountValues>({
    // The form holds '' for a choice not made yet, which the schema refuses.
    resolver: zodResolver(payoutAccountFormSchema) as never,
    defaultValues: PAYOUT_ACCOUNT_DEFAULTS,
  });
  const { control } = form;
  useUnsavedForm(control);
  const channel = useWatch({ control, name: 'channel' });
  const shown =
    channel === ''
      ? (['channel'] as const)
      : channel === 'BANK'
        ? ([...BANK_FIELDS, 'preferred'] as const)
        : ([...PHONE_FIELDS, 'preferred'] as const);
  const state = useDraftForm(form, {
    action: proposePayoutAccount,
    labels: Object.fromEntries(shown.map((name) => [name, LABELS[name]])),
    sent: { memberId },
    contextOrganisationId,
  });
  const field = (name: keyof PayoutAccountValues) => ({ control, name, label: LABELS[name] });
  return (
    <DraftForm
      state={state}
      submitLabel="Propose account"
      cancelHref={memberPaymentsPath(memberId)}
      reloadHref={newPayoutAccountPath(memberId)}
    >
      <DraftSelect
        {...field('channel')}
        required
        options={PAYOUT_ACCOUNT_CHANNELS.map((value) => ({ value, label: CHANNEL_NAMES[value] }))}
      />
      {channel !== '' && (
        <DraftTextField
          {...field('holderName')}
          required
          maxLength={HOLDER_MAX}
          help="As the bank or the mobile money service has it."
        />
      )}
      {channel === 'BANK' && (
        <>
          <DraftTextField {...field('number')} required maxLength={NUMBER_MAX} />
          <DraftTextField
            {...field('bankCode')}
            required
            maxLength={BANK_CODE_MAX}
            help="The code the bank is known by in payment files, such as 01."
          />
          <DraftTextField {...field('branchCode')} maxLength={BANK_CODE_MAX} />
        </>
      )}
      {channel === 'MOBILE_MONEY' && (
        <DraftPhoneField {...field('phone')} required country={country} />
      )}
      {channel !== '' && (
        <DraftSelect
          {...field('preferred')}
          required
          options={[
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
          ]}
          help="Payouts go here unless somebody chooses another way."
        />
      )}
    </DraftForm>
  );
}
