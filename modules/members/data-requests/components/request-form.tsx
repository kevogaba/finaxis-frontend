'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '../../applications/components/draft-form-parts';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { recordDataRequest } from '../request-actions';
import { kindLabel, REQUEST_KINDS } from '../request-rules';
import {
  datedRequestFormSchema,
  requestFormSchema,
  type RequestFormValues,
} from '../request-schema';

const KIND_OPTIONS = REQUEST_KINDS.map((value) => ({ value, label: kindLabel(value) }));

/** What a member asks for, and when. */
export function RequestForm({
  memberId,
  kind,
  responseDays,
  contextOrganisationId,
}: {
  memberId: string;
  /** Chosen beforehand, where the page was opened for one kind. */
  kind: string;
  /** The days the regulations give to answer, `null` for none, `undefined` where it can't be read. */
  responseDays: number | null | undefined;
  contextOrganisationId: string;
}) {
  const form = useForm<RequestFormValues>({
    resolver: zodResolver(responseDays === null ? datedRequestFormSchema : requestFormSchema),
    defaultValues: { kind, receivedOn: '', dueOn: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: recordDataRequest,
    labels: { kind: 'What they ask for', receivedOn: 'Received on', dueOn: 'Due on' },
    sent: { memberId },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Record request" cancelHref={`/members/${memberId}`}>
      <DraftSelect
        control={control}
        name="kind"
        label="What they ask for"
        required
        options={KIND_OPTIONS}
      />
      <DraftTextField
        control={control}
        name="receivedOn"
        label="Received on"
        type="date"
        help={
          typeof responseDays === 'number'
            ? `Leave empty for the institution's business date. The answer is due ${responseDays} days later.`
            : "Leave empty for the institution's business date."
        }
      />
      {typeof responseDays !== 'number' && (
        <DraftTextField
          control={control}
          name="dueOn"
          label="Due on"
          type="date"
          required={responseDays === null}
          help={
            responseDays === null
              ? 'The last day to answer.'
              : 'The last day to answer. Leave empty if the regulations set it.'
          }
        />
      )}
    </DraftForm>
  );
}
