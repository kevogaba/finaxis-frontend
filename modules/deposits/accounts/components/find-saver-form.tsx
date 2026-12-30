'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { payerSchema, type PayerValues } from '@/modules/shares/accounts/payment-schemas';
import { findSaver } from '../deposit-account-actions';

const LABELS = { memberNumber: 'Member number' } as const;

/** Whose account it is. Nothing is changed here, so leaving it holds nobody back. */
export function FindSaverForm({
  cancelHref,
  contextOrganisationId,
}: {
  cancelHref: string;
  contextOrganisationId: string;
}) {
  const form = useForm<PayerValues>({
    resolver: zodResolver(payerSchema),
    defaultValues: { memberNumber: '' },
  });
  const state = useDraftForm(form, { action: findSaver, labels: LABELS, contextOrganisationId });
  return (
    <DraftForm state={state} submitLabel="Continue" cancelHref={cancelHref}>
      <DraftTextField
        control={form.control}
        name="memberNumber"
        label={LABELS.memberNumber}
        required
        maxLength={100}
        help="The whole number. To look for a member by name, open Members and use Open an account on their Deposits tab."
      />
    </DraftForm>
  );
}
