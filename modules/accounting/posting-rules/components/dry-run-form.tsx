'use client';

import { useMemo } from 'react';
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { PageStack } from '@/components/data-display/page-stack';
import {
  dryRunFormSchema,
  type DryRunFormValues,
  type FactFormValues,
  type FactsFormValues,
} from '../facts-schema';
import type { MappingSetOptions } from '../posting-rule-service';
import { blankFact } from '../sample-facts';
import { dryRunAction } from '../simulation-actions';
import { FactFields, MappingSetField } from './facts-fields';
import { factsFormData } from './facts-form-data';
import { SimulationResult } from './simulation-result';
import { useSimulation } from './use-simulation';

const MAX_FACTS = 50;

interface DryRunFormProps {
  initial: {
    eventCode: string;
    productClass: string;
    postingDate: string;
    facts: FactFormValues[];
  };
  functionalCurrency: string | null;
  mappingSets: MappingSetOptions | null;
  contextOrganisationId?: string;
}

/** Try an event on a date: the platform picks the rule and the version, as a posting would. */
export function DryRunForm({
  initial,
  functionalCurrency,
  mappingSets,
  contextOrganisationId,
}: DryRunFormProps) {
  const schema = useMemo(() => dryRunFormSchema(functionalCurrency), [functionalCurrency]);
  const { control, handleSubmit } = useForm<DryRunFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { ...initial, mappingSetId: '' },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'facts' });
  const { state, pending, ranWith, start } = useSimulation(dryRunAction);
  const now = JSON.stringify(useWatch({ control }));

  const text = (
    name: FieldPath<DryRunFormValues> & ('eventCode' | 'productClass' | 'postingDate'),
    label: string,
    help: string,
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          label={label}
          type={name === 'postingDate' ? 'date' : 'text'}
          required={name !== 'productClass'}
          value={field.value}
          onChange={(event) => {
            field.onChange(event.target.value.toUpperCase());
          }}
          onBlur={field.onBlur}
          inputRef={field.ref}
          error={Boolean(fieldState.error)}
          helperText={fieldState.error?.message ?? help}
          slotProps={{
            htmlInput: { maxLength: name === 'postingDate' ? undefined : 64, spellCheck: false },
            inputLabel: name === 'postingDate' ? { shrink: true } : undefined,
          }}
        />
      )}
    />
  );

  const atLimit = fields.length >= MAX_FACTS;

  return (
    <PageStack>
      <Paper>
        <Box
          component="form"
          noValidate
          onSubmit={(event) => {
            void handleSubmit((values) => {
              const formData = factsFormData(values, functionalCurrency, contextOrganisationId);
              formData.set('eventCode', values.eventCode);
              formData.set('productClass', values.productClass);
              formData.set('postingDate', values.postingDate);
              start(formData, now);
            })(event);
          }}
          sx={{ p: 4.5, display: 'grid', gap: 4 }}
        >
          <Box
            sx={{
              display: 'grid',
              gap: 3,
              gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' },
            }}
          >
            {text('eventCode', 'Event code', 'As the product names it, e.g. SAVINGS_DEPOSIT.')}
            {text(
              'productClass',
              'Product class',
              'Optional. A rule for one product class answers only when you name it.',
            )}
            {text(
              'postingDate',
              'Posting date',
              'The version in force on this day answers. The period is not checked.',
            )}
            <MappingSetField
              control={control}
              name="mappingSetId"
              options={mappingSets}
              help="Needed when the rule uses account roles."
            />
          </Box>
          <Box
            component="section"
            aria-labelledby="amounts-heading"
            sx={{ display: 'grid', gap: 3 }}
          >
            <Box>
              <Typography id="amounts-heading" component="h2" variant="h5">
                Amounts
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
                Give each amount the rule&apos;s legs use, and no others.
              </Typography>
            </Box>
            {fields.map((field, index) => (
              <FactFields
                key={field.id}
                // The dry run's values are the sample's and more, so its control serves these fields.
                control={control as unknown as Control<FactsFormValues>}
                index={index}
                functionalCurrency={functionalCurrency}
                onRemove={
                  fields.length > 1
                    ? () => {
                        remove(index);
                      }
                    : undefined
                }
              />
            ))}
            <Box>
              <Button
                variant="outlined"
                disabled={atLimit}
                onClick={() => {
                  append(blankFact({ code: '', currencyCode: functionalCurrency ?? '' }));
                }}
              >
                Add amount
              </Button>
            </Box>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" variant="contained" loading={pending}>
              Run
            </Button>
          </Box>
        </Box>
      </Paper>
      {state && !pending && <SimulationResult state={state} outdated={ranWith !== now} />}
    </PageStack>
  );
}
