'use client';

import { Controller, useWatch, type Control, type FieldValues, type Path } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { formatAmount } from '@/lib/accounting/money';
import { factValue, type FactsFormValues } from '../facts-schema';
import type { MappingSetOptions } from '../posting-rule-service';
import type { FactPrompt } from '../sample-facts';

const FIELDS = {
  display: 'grid',
  gap: 3,
  gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' },
} as const;

interface FactFieldsProps {
  control: Control<FactsFormValues>;
  index: number;
  /** What the legs say about the amount; absent where the person names it (the dry run). */
  prompt?: FactPrompt;
  /** Shows Remove. */
  onRemove?: () => void;
  functionalCurrency: string | null;
}

/** One sample amount: how much, in which currency, at which rate, and for which position. */
export function FactFields({
  control,
  index,
  prompt,
  onRemove,
  functionalCurrency,
}: FactFieldsProps) {
  const needsReference = prompt?.needsReference ?? false;
  const fact = useWatch({ control, name: `facts.${index}` });
  // With the organisation's currency unknown the rate stays on offer and the platform decides.
  const foreign = functionalCurrency === null || fact.currencyCode.trim() !== functionalCurrency;
  const value = functionalCurrency !== null && foreign ? factValue(fact, functionalCurrency) : '';
  const headingId = `fact-${String(index)}-heading`;
  const text = (
    name: 'code' | 'amount' | 'currencyCode' | 'rate' | 'positionReference',
    label: string,
    options: { help?: string; required?: boolean; decimal?: boolean; maxLength?: number },
  ) => (
    <Controller
      name={`facts.${index}.${name}`}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          label={label}
          required={options.required}
          value={field.value}
          onChange={(event) => {
            const typed = event.target.value;
            field.onChange(
              name === 'currencyCode' || name === 'code' ? typed.toUpperCase() : typed,
            );
          }}
          onBlur={field.onBlur}
          inputRef={field.ref}
          error={Boolean(fieldState.error)}
          helperText={fieldState.error?.message ?? options.help}
          slotProps={{
            htmlInput: {
              inputMode: options.decimal ? 'decimal' : undefined,
              maxLength: options.maxLength,
              spellCheck: false,
            },
          }}
        />
      )}
    />
  );
  return (
    <Box
      role="group"
      aria-labelledby={headingId}
      sx={{ display: 'grid', gap: 3, p: 4, border: 1, borderColor: 'divider', borderRadius: 2 }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
        <Typography
          id={headingId}
          component="h3"
          variant="h6"
          sx={{ fontFamily: prompt ? 'monospace' : undefined, overflowWrap: 'anywhere' }}
        >
          {prompt?.code ?? `Amount ${String(index + 1)}`}
        </Typography>
        {onRemove && (
          <Button size="small" onClick={onRemove} aria-describedby={headingId}>
            Remove
          </Button>
        )}
      </Box>
      <Box sx={FIELDS}>
        {!prompt &&
          text('code', 'Amount code', {
            required: true,
            maxLength: 64,
            help: 'As the legs name it, e.g. PRINCIPAL.',
          })}
        {text('amount', 'Amount', { required: true, decimal: true })}
        {text('currencyCode', 'Currency', { required: true, maxLength: 3 })}
        {foreign &&
          text('rate', 'Exchange rate', {
            required: functionalCurrency !== null,
            decimal: true,
            help:
              functionalCurrency === null
                ? 'What one unit is worth in your own currency. Leave blank for your own currency.'
                : value === ''
                  ? `How many ${functionalCurrency} one ${fact.currencyCode || 'unit'} is worth.`
                  : `Worth ${formatAmount(value, functionalCurrency)}.`,
          })}
        {text('positionReference', 'Position reference', {
          required: needsReference,
          maxLength: 200,
          help: needsReference
            ? 'Posts to a control account, so give a loan, deposit or share account number.'
            : 'Needed only when a leg posts to a control account.',
        })}
      </Box>
    </Box>
  );
}

interface MappingSetFieldProps<Values extends FieldValues> {
  control: Control<Values>;
  name: Path<Values>;
  /** `null`: the approved sets could not be read. */
  options: MappingSetOptions | null;
  help: string;
}

/** The approved mapping set to try the role legs with. */
export function MappingSetField<Values extends FieldValues>({
  control,
  name,
  options,
  help,
}: MappingSetFieldProps<Values>) {
  if (options === null) {
    return (
      <Alert severity="info">
        We couldn&apos;t read the approved mapping sets, so you can&apos;t choose one here.
      </Alert>
    );
  }
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Autocomplete
          options={options.sets}
          value={options.sets.find((set) => set.id === field.value) ?? null}
          onChange={(_event, set) => {
            field.onChange(set?.id ?? '');
          }}
          getOptionLabel={(set) => `${set.code} · ${set.name}`}
          isOptionEqualToValue={(option, selected) => option.id === selected.id}
          noOptionsText="No approved mapping set."
          renderInput={(params) => (
            <TextField
              {...params}
              label="Mapping set"
              inputRef={field.ref}
              onBlur={field.onBlur}
              error={Boolean(fieldState.error)}
              helperText={
                fieldState.error?.message ??
                (options.truncated ? `${help} Only the first 100 sets by code are listed.` : help)
              }
            />
          )}
        />
      )}
    />
  );
}
