'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control } from 'react-hook-form';
import Box from '@mui/material/Box';
import { DescriptionList } from '@/components/data-display/description-list';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { toWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import { DraftTextField } from '@/modules/members/applications/components/draft-form-parts';
import {
  DraftWizard,
  type DraftStep,
} from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { CODE_MAX, NAME_MAX } from '../../products/loan-product-schemas';
import { proposePolicy } from '../policy-actions';
import { NEW_POLICY_PATH, nextPolicyPath, POLICIES_PATH, policyPath } from '../policy-rules';
import { policyFormSchema, statedStage, type PolicyFormValues } from '../policy-schemas';
import { StageTable } from './stage-table';
import { StagesField } from './stages-field';

interface PolicyFormProps {
  defaults: PolicyFormValues;
  currencyCode: string;
  /** The version this one follows, whose code it keeps. */
  followsId: string | null;
  contextOrganisationId: string;
}

/** A whole version of the approval rules: the stages are written one at a time and sent together. */
export function PolicyForm({
  defaults,
  currencyCode,
  followsId,
  contextOrganisationId,
}: PolicyFormProps) {
  const schema = useMemo(() => policyFormSchema(currencyCode), [currencyCode]);
  const form = useForm<PolicyFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = { name: 'Name', code: 'Code', effectiveFrom: 'Start date' };
  const steps: DraftStep<PolicyFormValues>[] = [
    {
      label: 'Name and start',
      helper: 'What they are called',
      labels,
      content: (
        <>
          <DraftTextField
            control={control}
            name="name"
            label={labels.name}
            required
            maxLength={NAME_MAX}
            help="Such as Standard approval rules."
          />
          <DraftTextField
            control={control}
            name="code"
            label={labels.code}
            required
            disabled={followsId !== null}
            maxLength={CODE_MAX}
            help={
              followsId === null
                ? 'Capital letters, digits and _, such as STANDARD. Every later version keeps it.'
                : 'Every version keeps the same code.'
            }
          />
          <DraftTextField
            control={control}
            name="effectiveFrom"
            label={labels.effectiveFrom}
            type="date"
            required
            help="The business date or later, within a year."
          />
        </>
      ),
    },
    {
      label: 'Stages',
      helper: 'Who decides on what',
      wide: true,
      labels: { stages: 'Stages' },
      content: <StagesField control={control} currencyCode={currencyCode} />,
    },
    {
      label: 'Review',
      helper: 'Check, then send',
      wide: true,
      labels: {},
      content: <ReviewStep control={control} currencyCode={currencyCode} />,
    },
  ];
  const state = useDraftForm(form, {
    action: proposePolicy,
    labels: { ...labels, stages: 'Stages' },
    sent: { currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftWizard
      label="Propose approval rules"
      form={form}
      steps={steps}
      state={state}
      submitLabel="Send for approval"
      cancelHref={followsId === null ? POLICIES_PATH : policyPath(followsId)}
      reloadHref={followsId === null ? NEW_POLICY_PATH : nextPolicyPath(followsId)}
    />
  );
}

function ReviewStep({
  control,
  currencyCode,
}: {
  control: Control<PolicyFormValues>;
  currencyCode: string;
}) {
  const values = useWatch({ control }) as PolicyFormValues;
  return (
    <Box sx={{ display: 'grid', gap: 4 }}>
      <DescriptionList
        items={[
          { label: 'Name', value: values.name },
          { label: 'Code', value: values.code.trim().toUpperCase() },
          { label: 'Start', value: formatBusinessDate(toWireDate(values.effectiveFrom), 'long') },
        ]}
      />
      <StageTable
        label="Stages"
        stages={values.stages.map(statedStage)}
        currencyCode={currencyCode}
      />
    </Box>
  );
}
