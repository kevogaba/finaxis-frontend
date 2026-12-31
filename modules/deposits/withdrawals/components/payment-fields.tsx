'use client';

import type { Control, FieldValues, Path } from 'react-hook-form';
import { DraftSelect } from '@/modules/members/applications/components/draft-form-parts';
import { PREFERRED } from '@/modules/payments/payouts/pay-back-form';
import { PAYOUT_CHANNELS } from '@/modules/payments/payouts/payout-contract';
import { PAYOUT_CHANNEL_LABELS } from '@/modules/payments/payouts/payout-rules';
import { SignersField } from '../../components/signers-field';
import type { Signer } from '../withdrawal-service';

export const CHANNEL_LABEL = 'How to pay it';

/** How the member gets the money, and who signed for it. */
export function PaymentFields<V extends FieldValues>({
  control,
  names,
  signers,
  required,
}: {
  control: Control<V>;
  names: { channel: Path<V>; signedBy: Path<V> };
  signers: readonly Signer[];
  /** `null` for an individual, who signs alone. */
  required: number | null;
}) {
  return (
    <>
      <DraftSelect
        control={control}
        name={names.channel}
        label={CHANNEL_LABEL}
        required
        options={[
          { value: PREFERRED, label: 'The way the member prefers' },
          ...PAYOUT_CHANNELS.map((value) => ({ value, label: PAYOUT_CHANNEL_LABELS[value] })),
        ]}
        help="A member with no approved account to be paid on gets cash at the till."
      />
      {required !== null && (
        <SignersField
          control={control}
          name={names.signedBy}
          signers={signers}
          required={required}
        />
      )}
    </>
  );
}
