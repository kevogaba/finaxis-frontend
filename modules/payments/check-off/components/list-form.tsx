'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftForm, DraftPicker } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { withLimits } from '../../accounts/components/settings-fields';
import type { Choices } from '../../accounts/settlement-account-service';
import { makeList } from '../cycle-actions';
import { listFormSchema, type ListFormValues } from '../cycle-form';
import { cyclePath } from '../cycle-rules';

const LABELS = { layoutId: 'Layout of the list' } as const;

/** Has the list of a month made, in the layout the employer takes. */
export function ListForm({
  cycleId,
  layoutId,
  layouts,
  contextOrganisationId,
}: {
  cycleId: string;
  /** The layout it was made in before. */
  layoutId: string | null;
  layouts: Choices;
  contextOrganisationId: string;
}) {
  const only = layouts.options.length === 1 ? layouts.options[0]?.value : undefined;
  const used = layouts.options.find(({ value }) => value === layoutId)?.value;
  const form = useForm<ListFormValues>({
    resolver: zodResolver(listFormSchema),
    defaultValues: { layoutId: used ?? only ?? '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: makeList,
    labels: LABELS,
    sent: { cycleId },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Make the list" cancelHref={cyclePath(cycleId)}>
      <DraftPicker
        control={control}
        name="layoutId"
        label={LABELS.layoutId}
        required
        options={layouts.options}
        help={withLimits('The columns the employer expects.', layouts, 'layouts')}
      />
    </DraftForm>
  );
}
