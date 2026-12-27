'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import {
  DraftForm,
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { sayWhose } from '../unidentified-actions';
import { CLAIM_KINDS } from '../unidentified-contract';
import {
  claimFormSchema,
  REASON_MAX,
  REFUND_REFERENCE_MAX,
  type ClaimValues,
} from '../unidentified-form';
import { itemPath, KIND_HELP, KIND_LABELS, UNIDENTIFIED_PATH } from '../unidentified-rules';

/** Whose money it is, or that the bank sent it back. A second person approves before it moves. */
export function ClaimForm({
  itemId,
  employers,
  employersHelp,
  contextOrganisationId,
}: {
  itemId: string;
  /** `null` where the reader can't see employers: an employer is then no choice. */
  employers: readonly SelectOption[] | null;
  employersHelp?: string;
  contextOrganisationId: string;
}) {
  const form = useForm<ClaimValues>({
    resolver: zodResolver(claimFormSchema),
    defaultValues: { kind: '', memberNumber: '', employerId: '', refundReference: '', reason: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const kind = useWatch({ control, name: 'kind' });
  const state = useDraftForm(form, {
    action: sayWhose,
    labels: {
      kind: 'What is it',
      ...(kind === 'IDENTIFY' && { memberNumber: 'Member number' }),
      ...(kind === 'EMPLOYER' && { employerId: 'Employer' }),
      ...(kind === 'REFUND' && { refundReference: 'Reference of the money sent back' }),
      reason: 'How do you know',
    },
    sent: { itemId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Submit for approval"
      cancelHref={UNIDENTIFIED_PATH}
      reloadHref={itemPath(itemId)}
    >
      <DraftSelect
        control={control}
        name="kind"
        label="What is it"
        required
        options={CLAIM_KINDS.filter((value) => value !== 'EMPLOYER' || employers !== null).map(
          (value) => ({ value, label: KIND_LABELS[value] }),
        )}
        help={kind === '' ? undefined : KIND_HELP[kind]}
      />
      {kind === 'IDENTIFY' && (
        <DraftTextField
          control={control}
          name="memberNumber"
          label="Member number"
          required
          maxLength={100}
          help="The whole number. You see the member's name once you submit."
        />
      )}
      {kind === 'EMPLOYER' && (
        <DraftPicker
          control={control}
          name="employerId"
          label="Employer"
          required
          options={employers ?? []}
          help={employersHelp}
        />
      )}
      {kind === 'REFUND' && (
        <DraftTextField
          control={control}
          name="refundReference"
          label="Reference of the money sent back"
          required
          maxLength={REFUND_REFERENCE_MAX}
          help="As the bank or provider gives it."
        />
      )}
      <DraftTextField
        control={control}
        name="reason"
        label="How do you know"
        required
        multiline
        maxLength={REASON_MAX}
        help="Whoever approves reads this. For example, the member showed the bank slip."
      />
    </DraftForm>
  );
}
