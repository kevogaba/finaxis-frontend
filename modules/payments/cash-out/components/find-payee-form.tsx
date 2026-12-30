'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { MY_TILL_PATH } from '../../my-till/my-till-rules';
import { findPayee } from '../cash-out-actions';
import { payeeSchema, type PayeeValues } from '../cash-out-form';

/** Who is at the counter. Nothing is recorded here. */
export function FindPayeeForm({
  to = 'cash',
  contextOrganisationId,
}: {
  /** What is shown once they are found: the cash that waits for them, or their savings. */
  to?: 'cash' | 'savings';
  contextOrganisationId: string;
}) {
  const form = useForm<PayeeValues>({
    resolver: zodResolver(payeeSchema),
    defaultValues: { memberNumber: '' },
  });
  const state = useDraftForm(form, {
    action: findPayee,
    labels: { memberNumber: 'Member number' },
    sent: { to },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel={to === 'savings' ? 'Show their savings' : 'Show what they are owed'}
      cancelHref={MY_TILL_PATH}
    >
      <DraftTextField
        control={form.control}
        name="memberNumber"
        label="Member number"
        required
        maxLength={100}
        help="The whole number. To look for a member by name, open Members and use Find a member."
      />
    </DraftForm>
  );
}
