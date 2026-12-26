'use client';

import Alert from '@mui/material/Alert';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { FileField } from '../../applications/components/document-form';
import { DraftForm, DraftTextField } from '../../applications/components/draft-form-parts';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { addExitDocument, saveResolution } from '../exit-actions';
import { exitsHref } from '../exit-query';
import {
  exitFileFormSchema,
  resolutionFormSchema,
  type ExitFileValues,
  type ResolutionFormValues,
} from '../exit-schema';

interface EvidenceFormProps {
  memberId: string;
  exit: { id: string; rowVersion: number };
  contextOrganisationId: string;
}

const waysOut = (memberId: string) => {
  const back = exitsHref(memberId);
  return { cancelHref: back, reloadHref: back, reloadLabel: 'See the exit' };
};

/** The one file that proves the exit. */
export function ExitFileForm({
  memberId,
  exit,
  documentType,
  replaces,
  contextOrganisationId,
}: EvidenceFormProps & { documentType: 'SIGNED_FORM' | 'DEATH_RECORD'; replaces: boolean }) {
  const form = useForm<ExitFileValues>({
    resolver: zodResolver(exitFileFormSchema) as never,
    defaultValues: { file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await addExitDocument(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: { file: 'File' },
    draft: { memberId, rowVersion: exit.rowVersion },
    sent: { exitId: exit.id, documentType },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save file" {...waysOut(memberId)}>
      {replaces && (
        <Alert severity="warning">
          This takes the place of the file on record, which is destroyed for good.
        </Alert>
      )}
      <FileField control={control} />
    </DraftForm>
  );
}

/** The resolution that expelled the member. */
export function ResolutionForm({
  memberId,
  exit,
  reference,
  contextOrganisationId,
}: EvidenceFormProps & { reference: string | null }) {
  const form = useForm<ResolutionFormValues>({
    resolver: zodResolver(resolutionFormSchema),
    defaultValues: { resolutionReference: reference ?? '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: saveResolution,
    labels: { resolutionReference: 'Resolution reference' },
    draft: { memberId, rowVersion: exit.rowVersion },
    sent: { exitId: exit.id },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save reference" {...waysOut(memberId)}>
      <DraftTextField
        control={control}
        name="resolutionReference"
        label="Resolution reference"
        required
        maxLength={100}
        help="The number of the minutes that expelled them."
      />
    </DraftForm>
  );
}
