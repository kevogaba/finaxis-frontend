'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { FileField } from '@/modules/members/applications/components/document-form';
import { DraftForm } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { documentFile } from '@/modules/members/applications/documents-schema';

const minuteFormSchema = z.object({ file: documentFile });
type MinuteFormValues = z.input<typeof minuteFormSchema>;

/** Attaches the minute of a general meeting to the record that `sent` names. */
export function MinuteForm({
  attach,
  sent,
  cancelHref,
  contextOrganisationId,
}: {
  /** The Server Action. */
  attach: FormAction;
  sent: Record<string, string>;
  cancelHref: string;
  contextOrganisationId: string;
}) {
  const form = useForm<MinuteFormValues>({
    resolver: zodResolver(minuteFormSchema) as never,
    defaultValues: { file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await attach(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: { file: 'File' },
    sent,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Attach minute" cancelHref={cancelHref}>
      <FileField control={control} />
    </DraftForm>
  );
}
