'use client';

import { useController, type Control, type FieldValues, type Path } from 'react-hook-form';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';

export const SIGNERS_LABEL = 'Who signed';

/** The people who may sign for a joint, group or company member, to tick who did. Holds their ids. */
export function SignersField<V extends FieldValues>({
  control,
  name,
  signers,
  required,
}: {
  control: Control<V>;
  name: Path<V>;
  signers: readonly { id: string; name: string }[];
  /** How many the member's mandate asks for. */
  required: number;
}) {
  const { field, fieldState } = useController({ control, name });
  const chosen: readonly string[] = field.value;
  const helpId = `${name}-help`;
  return (
    <FormControl component="fieldset" error={fieldState.invalid} aria-describedby={helpId}>
      <FormLabel component="legend">{SIGNERS_LABEL}</FormLabel>
      <FormGroup>
        {signers.map(({ id, name: person }, index) => (
          <FormControlLabel
            key={id}
            label={person}
            control={
              <Checkbox
                name={`${name}-${id}`}
                checked={chosen.includes(id)}
                slotProps={{ input: index === 0 ? { ref: field.ref } : {} }}
                onChange={(_event, ticked) => {
                  field.onChange(ticked ? [...chosen, id] : chosen.filter((one) => one !== id));
                }}
                onBlur={field.onBlur}
              />
            }
          />
        ))}
      </FormGroup>
      <FormHelperText id={helpId}>
        {fieldState.error?.message ??
          (required === 1
            ? 'One of them has to sign.'
            : `At least ${String(required)} of them have to sign.`)}
      </FormHelperText>
    </FormControl>
  );
}
