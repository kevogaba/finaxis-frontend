'use client';

import { startTransition, useActionState, useMemo, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { factsFormSchema, type FactsFormValues } from '../facts-schema';
import { submitRuleVersionAction } from '../posting-rule-actions';
import type { MappingSetOptions } from '../posting-rule-service';
import { blankFact, type FactPrompt } from '../sample-facts';
import { FactFields, MappingSetField } from './facts-fields';
import { factsFormData } from './facts-form-data';
import { unconfirmed } from './unconfirmed';

interface SubmitVersionFormProps {
  version: { id: string; ruleId: string; rowVersion: number };
  prompts: readonly FactPrompt[];
  functionalCurrency: string | null;
  /** The legs name a role, so a mapping set can be tried with them. */
  usesRoles: boolean;
  mappingSets: MappingSetOptions | null;
  cancelHref: string;
  contextOrganisationId?: string;
}

/** Submit a draft: one sample amount for each amount its legs use. The platform refuses a version
 * whose sample doesn't balance, and keeps none of these amounts. */
export function SubmitVersionForm({
  version,
  prompts,
  functionalCurrency,
  usesRoles,
  mappingSets,
  cancelHref,
  contextOrganisationId,
}: SubmitVersionFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const schema = useMemo(() => factsFormSchema(functionalCurrency), [functionalCurrency]);
  const { control, handleSubmit } = useForm<FactsFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { mappingSetId: '', facts: prompts.map(blankFact) },
  });
  useUnsavedForm(control);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await submitRuleVersionAction(version, previous, formData);
      } catch (caught) {
        unstable_rethrow(caught);
        return unconfirmed();
      }
    },
    null,
  );
  const failure = state && !state.ok ? state : null;

  const onValid = (values: FactsFormValues) => {
    const formData = factsFormData(values, functionalCurrency, contextOrganisationId);
    formData.set('idempotencyKey', idempotencyKey);
    startTransition(() => {
      formAction(formData);
    });
  };

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
      sx={{ p: 4.5, display: 'grid', gap: 4 }}
    >
      {failure && !pending && (
        <Alert severity="error">
          {failure.formError}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {usesRoles && (
        <MappingSetField
          control={control}
          name="mappingSetId"
          options={mappingSets}
          help="Optional. With a set, the accounts behind the roles are checked too; without one, only the arithmetic is."
        />
      )}
      {prompts.map((prompt, index) => (
        <FactFields
          key={prompt.code}
          control={control}
          index={index}
          prompt={prompt}
          functionalCurrency={functionalCurrency}
        />
      ))}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Submit for approval
        </Button>
      </Box>
    </Box>
  );
}
