'use client';

import { useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { factsFormSchema, type FactsFormValues } from '../facts-schema';
import type { MappingSetOptions } from '../posting-rule-service';
import { blankFact, type FactPrompt } from '../sample-facts';
import { previewVersionAction } from '../simulation-actions';
import { FactFields, MappingSetField } from './facts-fields';
import { factsFormData } from './facts-form-data';
import { SimulationResult } from './simulation-result';
import { useSimulation } from './use-simulation';

interface PreviewVersionFormProps {
  versionId: string;
  prompts: readonly FactPrompt[];
  functionalCurrency: string | null;
  usesRoles: boolean;
  mappingSets: MappingSetOptions | null;
  contextOrganisationId?: string;
}

/** Try a version, in any status, with one sample for each amount its legs use. */
export function PreviewVersionForm({
  versionId,
  prompts,
  functionalCurrency,
  usesRoles,
  mappingSets,
  contextOrganisationId,
}: PreviewVersionFormProps) {
  const schema = useMemo(() => factsFormSchema(functionalCurrency), [functionalCurrency]);
  const { control, handleSubmit } = useForm<FactsFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { mappingSetId: '', facts: prompts.map(blankFact) },
  });
  const { state, pending, ranWith, start } = useSimulation(
    previewVersionAction.bind(null, versionId),
  );
  const now = JSON.stringify(useWatch({ control }));

  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      <Paper>
        <Box
          component="form"
          noValidate
          onSubmit={(event) => {
            void handleSubmit((values) => {
              start(factsFormData(values, functionalCurrency, contextOrganisationId), now);
            })(event);
          }}
          sx={{ p: 4.5, display: 'grid', gap: 4 }}
        >
          {usesRoles && (
            <MappingSetField
              control={control}
              name="mappingSetId"
              options={mappingSets}
              help="Needed here: the legs use account roles, and the set says which account each one is."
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
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" variant="contained" loading={pending}>
              Preview
            </Button>
          </Box>
        </Box>
      </Paper>
      {state && !pending && <SimulationResult state={state} outdated={ranWith !== now} />}
    </Box>
  );
}
