'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { accountPath } from '../../accounts/deposit-account-rules';
import { askToEndEarly } from '../term-actions';
import { endEarlyPath } from '../term-rules';
import { endEarlySchema, type EndEarlyValues } from '../term-schemas';

const LABELS = { reason: 'Why' };

/** Asks a second person to end the deposit early. */
export function EndEarlyForm({
  accountId,
  contextOrganisationId,
}: {
  accountId: string;
  contextOrganisationId: string;
}) {
  const form = useForm<EndEarlyValues>({
    resolver: zodResolver(endEarlySchema),
    defaultValues: { reason: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: askToEndEarly,
    labels: LABELS,
    sent: { accountId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Ask for approval"
      cancelHref={accountPath('savings', accountId)}
      reloadHref={endEarlyPath(accountId)}
    >
      <DraftTextField
        control={control}
        name="reason"
        label={LABELS.reason}
        required
        maxLength={500}
        help="Whoever approves reads this. It is kept with the account."
      />
    </DraftForm>
  );
}
