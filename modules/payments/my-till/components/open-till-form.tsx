'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { UUID_PATTERN } from '@/lib/api/wire';
import { DraftForm, DraftPicker } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { Choices } from '../../accounts/settlement-account-service';
import { TILLS_PATH } from '../../tills/till-rules';
import { openTill } from '../my-till-actions';

const schema = z.object({ tillId: z.string().regex(UUID_PATTERN, 'Choose a till.') });
const labels = { tillId: 'Till' };

/** Takes a till for today: one person has one till a day. */
export function OpenTillForm({
  tills,
  contextOrganisationId,
}: {
  tills: Choices;
  contextOrganisationId: string;
}) {
  const [only] = tills.options;
  const form = useForm<{ tillId: string }>({
    resolver: zodResolver(schema),
    defaultValues: { tillId: tills.options.length === 1 && only ? only.value : '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, { action: openTill, labels, contextOrganisationId });
  return (
    <DraftForm state={state} submitLabel="Open till" cancelHref={TILLS_PATH}>
      <DraftPicker
        control={control}
        name="tillId"
        label={labels.tillId}
        required
        options={tills.options}
        help={
          tills.truncated
            ? 'Only the first 50 tills are looked at. Select a branch at the top of the page to see its own.'
            : 'Only tills nobody has open are listed.'
        }
      />
    </DraftForm>
  );
}
