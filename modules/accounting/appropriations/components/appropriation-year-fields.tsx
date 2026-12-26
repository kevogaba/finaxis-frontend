'use client';

import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import { APPROPRIATION_TEXT_MAX } from '../appropriation-contract';
import type { AppropriationFormValues } from '../appropriation-form-schema';

const DATES = [
  {
    name: 'yearEndDate',
    label: 'Year end',
    help: 'The last day of the year whose surplus this is.',
  },
  { name: 'agmDate', label: 'AGM date', help: 'The day the members resolved it.' },
  {
    name: 'postingDate',
    label: 'Posting date',
    help: 'The day the journal is dated: the AGM date or later.',
  },
] as const;

/** The year, when its members resolved it, and where its surplus comes from. */
export function AppropriationYearFields({
  form: { control, register, formState },
}: {
  form: UseFormReturn<AppropriationFormValues>;
}) {
  const { errors } = formState;
  const source = useWatch({ control, name: 'surplusSource' });
  return (
    <>
      {DATES.map(({ name, label, help }) => (
        <TextField
          key={name}
          label={label}
          type="date"
          required
          {...register(name)}
          error={Boolean(errors[name])}
          helperText={errors[name]?.message ?? help}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      ))}
      <Controller
        name="surplusSource"
        control={control}
        render={({ field: { ref, ...field }, fieldState }) => (
          <FormControl component="fieldset" error={Boolean(fieldState.error)}>
            <FormLabel component="legend">Net surplus</FormLabel>
            <RadioGroup {...field}>
              <FormControlLabel
                value="LEDGER"
                control={<Radio slotProps={{ input: { ref } }} />}
                label="From the ledger: what closing the year posted"
              />
              <FormControlLabel
                value="DECLARED"
                control={<Radio />}
                label="Declared: for a year that ended before your opening balances"
              />
            </RadioGroup>
            {fieldState.error && <FormHelperText>{fieldState.error.message}</FormHelperText>}
          </FormControl>
        )}
      />
      {source === 'DECLARED' && (
        <TextField
          label="Declared surplus"
          required
          {...register('declaredNetSurplus')}
          error={Boolean(errors.declaredNetSurplus)}
          helperText={
            errors.declaredNetSurplus?.message ??
            "The year's net surplus from its audited accounts. Start a loss with a minus sign."
          }
          slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
        />
      )}
      <TextField
        label="Narrative"
        multiline
        minRows={2}
        {...register('narrative')}
        error={Boolean(errors.narrative)}
        helperText={errors.narrative?.message ?? "Optional. It becomes the journal's narrative."}
        slotProps={{ htmlInput: { maxLength: APPROPRIATION_TEXT_MAX } }}
      />
    </>
  );
}
