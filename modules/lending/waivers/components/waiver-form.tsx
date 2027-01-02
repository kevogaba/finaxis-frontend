'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { ChoiceField } from '../../components/form-fields';
import { formatMoney } from '../../products/loan-product-rules';
import { askWaiver } from '../waiver-actions';
import type { WaiverKind } from '../waiver-contract';
import { WAIVER_LABELS, waiversPath } from '../waiver-rules';
import { WAIVER_REASON_MAX, waiverFormSchema, type WaiverFormValues } from '../waiver-schemas';

interface WaiverFormProps {
  loanId: string;
  /** The parts that can be waived, each with what is owed of it. */
  parts: readonly { kind: WaiverKind; owed: string }[];
  currencyCode: string;
  contextOrganisationId: string;
}

const FEES_NOTE = ' Insurance is part of it and can’t be waived.';

/** Asks that a member need not pay part of what they owe. A second person approves it. */
export function WaiverForm({
  loanId,
  parts,
  currencyCode,
  contextOrganisationId,
}: WaiverFormProps) {
  const schema = useMemo(
    () =>
      waiverFormSchema(
        currencyCode,
        Object.fromEntries(parts.map(({ kind, owed }) => [kind, owed])),
      ),
    [currencyCode, parts],
  );
  const [only, ...others] = parts;
  const form = useForm<WaiverFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      kind: only !== undefined && others.length === 0 ? only.kind : '',
      amount: '',
      reason: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = { kind: 'What to waive', amount: `How much (${currencyCode})`, reason: 'Why' };
  const state = useDraftForm(form, {
    action: askWaiver,
    labels,
    sent: { loanId, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Ask for approval" cancelHref={waiversPath(loanId)}>
      <ChoiceField
        control={control}
        name="kind"
        label={labels.kind}
        choices={parts.map(({ kind, owed }) => ({
          value: kind,
          label: WAIVER_LABELS[kind],
          help: `${formatMoney(owed, currencyCode)} is owed.${kind === 'FEE_WAIVER' ? FEES_NOTE : ''}`,
        }))}
      />
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help="All that is owed of it, or a part."
      />
      <DraftTextField
        control={control}
        name="reason"
        label={labels.reason}
        required
        multiline
        maxLength={WAIVER_REASON_MAX}
        help="Whoever approves reads this. It is kept with the loan."
      />
    </DraftForm>
  );
}
