'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { startCheque } from '../cheque-actions';
import { startChequeSchema, type StartChequeValues } from '../cheque-form';
import { CHEQUES_PATH } from '../cheque-rules';

const LABELS = { memberNumber: 'Member number' } as const;

/** Whose payment the cheque is. Nothing is recorded here, so leaving it holds nobody back. */
export function StartChequeForm({ contextOrganisationId }: { contextOrganisationId: string }) {
  const form = useForm<StartChequeValues>({
    resolver: zodResolver(startChequeSchema),
    defaultValues: { memberNumber: '' },
  });
  const state = useDraftForm(form, {
    action: startCheque,
    labels: LABELS,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Continue" cancelHref={CHEQUES_PATH}>
      <DraftTextField
        control={form.control}
        name="memberNumber"
        label={LABELS.memberNumber}
        required
        maxLength={100}
        help="The whole number. To look for a member by name, open Members and use Find a member."
      />
    </DraftForm>
  );
}
