'use client';

import { useController, type Control, type FieldValues, type Path } from 'react-hook-form';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Typography from '@mui/material/Typography';

interface FieldProps<V extends FieldValues> {
  control: Control<V>;
  name: Path<V>;
  label: string;
}

export interface Choice {
  value: string;
  label: string;
  help: string;
}

/** One of a few choices, each with what it leads to. */
export function ChoiceField<V extends FieldValues>({
  control,
  name,
  label,
  choices,
}: FieldProps<V> & { choices: readonly Choice[] }) {
  const { field, fieldState } = useController({ control, name });
  const error = fieldState.error?.message;
  return (
    <FormControl error={Boolean(error)} required>
      <FormLabel id={`${name}-label`}>{label}</FormLabel>
      <RadioGroup
        aria-labelledby={`${name}-label`}
        aria-describedby={error ? `${name}-error` : undefined}
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        sx={{ gap: 2, mt: 2 }}
      >
        {choices.map(({ value, label: text, help }, index) => (
          <FormControlLabel
            key={value}
            value={value}
            control={
              <Radio
                slotProps={{
                  input: {
                    ref: index === 0 ? field.ref : undefined,
                    'aria-describedby': `${name}-${value}`,
                  },
                }}
              />
            }
            label={
              <>
                {text}
                <Typography
                  id={`${name}-${value}`}
                  component="span"
                  variant="body2"
                  aria-hidden
                  sx={{ display: 'block', color: 'text.secondary' }}
                >
                  {help}
                </Typography>
              </>
            }
          />
        ))}
      </RadioGroup>
      {error && <FormHelperText id={`${name}-error`}>{error}</FormHelperText>}
    </FormControl>
  );
}

/** Something a person declares, which has to be true. */
export function DeclaredField<V extends FieldValues>({ control, name, label }: FieldProps<V>) {
  const { field, fieldState } = useController({ control, name });
  const error = fieldState.error?.message;
  return (
    <FormControl error={Boolean(error)}>
      <FormControlLabel
        label={label}
        control={
          <Checkbox
            name={field.name}
            checked={field.value === true}
            onChange={field.onChange}
            onBlur={field.onBlur}
            slotProps={{
              input: {
                ref: field.ref,
                'aria-invalid': Boolean(error),
                'aria-describedby': error ? `${name}-error` : undefined,
              },
            }}
          />
        }
      />
      {error && <FormHelperText id={`${name}-error`}>{error}</FormHelperText>}
    </FormControl>
  );
}
