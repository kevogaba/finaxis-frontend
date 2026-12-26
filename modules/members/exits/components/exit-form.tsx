'use client';

import Alert from '@mui/material/Alert';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '../../applications/components/draft-form-parts';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { recordExit } from '../exit-actions';
import { exitsHref } from '../exit-query';
import type { ExitKind } from '../exit-query';
import { exitFormSchema, type ExitFormValues } from '../exit-schema';

/** What recording each kind does. */
const EFFECTS: Record<ExitKind, string> = {
  VOLUNTARY:
    'They are leaving as soon as you save, and are told so. The exit takes effect after the notice that the by-laws set. Until then it can be withdrawn at once.',
  DECEASED:
    'The account is closing as soon as you save. Nobody is told until somebody else completes the exit, and then the nominees are.',
  EXPELLED:
    'They are leaving as soon as you save, and are told so. There is no notice: the exit takes effect today.',
};

/** Why a member leaves, with what that kind of exit needs from the start. */
export function ExitForm({
  member,
  kinds,
  contextOrganisationId,
}: {
  member: { memberId: string; rowVersion: number };
  kinds: readonly SelectOption[];
  contextOrganisationId: string;
}) {
  const form = useForm<ExitFormValues>({
    resolver: zodResolver(exitFormSchema),
    defaultValues: { kind: '', noticeGivenOn: '', resolutionReference: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const kind = useWatch({ control, name: 'kind' });
  const voluntary = kind === 'VOLUNTARY';
  const expelled = kind === 'EXPELLED';
  const state = useDraftForm(form, {
    action: recordExit,
    labels: {
      kind: 'Why they leave',
      ...(voluntary && { noticeGivenOn: 'Notice given on' }),
      ...(expelled && { resolutionReference: 'Resolution reference' }),
    },
    draft: member,
    contextOrganisationId,
  });
  const back = exitsHref(member.memberId);
  return (
    <DraftForm
      state={state}
      submitLabel="Record exit"
      cancelHref={back}
      reloadHref={back}
      reloadLabel="See their exits"
    >
      <DraftSelect
        control={control}
        name="kind"
        label="Why they leave"
        required
        options={[...kinds]}
        help="What proves it can be added once the exit is recorded."
      />
      {kind !== '' && (
        <Alert severity="info" role="note">
          {EFFECTS[kind as ExitKind]}
        </Alert>
      )}
      {voluntary && (
        <DraftTextField
          control={control}
          name="noticeGivenOn"
          label="Notice given on"
          type="date"
          help="Leave empty for the institution's business date."
        />
      )}
      {expelled && (
        <DraftTextField
          control={control}
          name="resolutionReference"
          label="Resolution reference"
          maxLength={100}
          help="Optional now, and needed before the exit is completed. The number of the minutes that expelled them."
        />
      )}
    </DraftForm>
  );
}
