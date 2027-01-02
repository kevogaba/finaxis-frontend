'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { payerSchema, type PayerValues } from '@/modules/shares/accounts/payment-schemas';
import { findBorrower } from '../application-actions';
import { APPLICATIONS_PATH } from '../application-rules';

const LABELS = { memberNumber: 'Member number' } as const;

/** Who the loan is for. Nothing is changed here, so leaving it holds nobody back. */
export function FindBorrowerForm({ contextOrganisationId }: { contextOrganisationId: string }) {
  const form = useForm<PayerValues>({
    resolver: zodResolver(payerSchema),
    defaultValues: { memberNumber: '' },
  });
  const state = useDraftForm(form, { action: findBorrower, labels: LABELS, contextOrganisationId });
  return (
    <DraftForm state={state} submitLabel="Continue" cancelHref={APPLICATIONS_PATH}>
      <DraftTextField
        control={form.control}
        name="memberNumber"
        label={LABELS.memberNumber}
        required
        maxLength={100}
        help="The whole number. To look for a member by name, open Members and use New application on their Loans tab."
      />
    </DraftForm>
  );
}
