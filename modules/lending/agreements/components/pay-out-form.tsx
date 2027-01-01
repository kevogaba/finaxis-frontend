'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { LastQuestion } from '@/modules/deposits/components/last-question';
import { DraftForm } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { ChoiceField } from '../../components/form-fields';
import type { LoanPayoutChannel } from '../../loans/loan-contract';
import { payOut } from '../agreement-actions';
import { offerPath, PAYOUT_WAYS, payOutPath } from '../agreement-rules';
import { payOutSchema } from '../agreement-schemas';

const LABEL = 'How the member gets it';
interface PayOutValues {
  channel: LoanPayoutChannel | '';
}
type Accounts = Readonly<Record<'BANK' | 'MOBILE_MONEY', string | null>>;

/** Where the money goes. It is asked once more, because it can't be taken back. */
export function PayOutForm({
  applicationId,
  rowVersion,
  part,
  netText,
  accounts,
  contextOrganisationId,
}: {
  applicationId: string;
  rowVersion: number;
  /** What is paid out now when that isn't all that is left; else `null`. */
  part: string | null;
  /** What the member gets, in words. */
  netText: string;
  /** The approved accounts they are paid on, masked; `null` where the reader may not see them. */
  accounts: Accounts | null;
  contextOrganisationId: string;
}) {
  const form = useForm<PayOutValues>({
    resolver: zodResolver(payOutSchema) as never,
    defaultValues: { channel: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const [asking, setAsking] = useState(false);
  const channel = useWatch({ control, name: 'channel' });
  const way = PAYOUT_WAYS.find(({ value }) => value === channel);
  const noAccount =
    accounts !== null &&
    (channel === 'BANK' || channel === 'MOBILE_MONEY') &&
    accounts[channel] === null;
  const state = useDraftForm(form, {
    action: payOut,
    labels: { channel: LABEL },
    sent: { applicationId, rowVersion: String(rowVersion), amount: part ?? '' },
    contextOrganisationId,
  });
  const close = () => {
    setAsking(false);
  };
  return (
    <>
      <DraftForm
        state={{
          ...state,
          save: () => {
            void form.handleSubmit(() => {
              setAsking(true);
            }, state.save)();
          },
        }}
        submitLabel="Pay out"
        cancelHref={offerPath(applicationId)}
        reloadHref={payOutPath(applicationId)}
      >
        <ChoiceField
          control={control}
          name="channel"
          label={LABEL}
          choices={PAYOUT_WAYS.map(({ value, label, help }) => {
            const masked =
              value === 'BANK' || value === 'MOBILE_MONEY' ? accounts?.[value] : undefined;
            return { value, help, label: masked ? `${label}, ${masked}` : label };
          })}
        />
        {noAccount && (
          <Alert severity="warning">
            No such account is approved for this member. The money then waits in Payouts until one
            is, and the member pays interest meanwhile.
          </Alert>
        )}
      </DraftForm>
      {way && (
        <LastQuestion
          open={asking}
          title={`Pay out ${netText}?`}
          confirmLabel="Pay it out"
          onClose={close}
          onConfirm={() => {
            close();
            state.save();
          }}
        >
          {way.label}. The loan starts today, and interest is counted from now on.
        </LastQuestion>
      )}
    </>
  );
}
