'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { payerSchema, type PayerValues } from '../payment-schemas';
import { findSharePayer } from '../share-account-actions';
import { SHARE_ACCOUNTS_PATH } from '../share-account-rules';

const LABELS = { memberNumber: 'Member number' } as const;

/** Who is paying. Nothing is changed here, so leaving it holds nobody back. */
export function FindPayerForm({ contextOrganisationId }: { contextOrganisationId: string }) {
  const form = useForm<PayerValues>({
    resolver: zodResolver(payerSchema),
    defaultValues: { memberNumber: '' },
  });
  const state = useDraftForm(form, {
    action: findSharePayer,
    labels: LABELS,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Continue" cancelHref={SHARE_ACCOUNTS_PATH}>
      <DraftTextField
        control={form.control}
        name="memberNumber"
        label={LABELS.memberNumber}
        required
        maxLength={100}
        help="The whole number. To look for a member by name, open Members and use Record payment on their Shares tab."
      />
    </DraftForm>
  );
}
