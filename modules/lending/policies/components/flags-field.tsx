'use client';

import {
  useController,
  type Control,
  type FieldPathByValue,
  type FieldValues,
} from 'react-hook-form';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import { FLAGS, type Flag } from '../policy-contract';

/** The special kinds of loan, of which one loan may be several. */
export function FlagsField<V extends FieldValues>({
  control,
  name,
  legend,
  labels,
  help,
}: {
  control: Control<V>;
  name: FieldPathByValue<V, Flag[]>;
  legend: string;
  labels: Record<Flag, string>;
  help: string;
}) {
  const { field } = useController({ control, name });
  const ticked: readonly Flag[] = field.value;
  return (
    <FormControl component="fieldset">
      <FormLabel component="legend">{legend}</FormLabel>
      {FLAGS.map((flag) => (
        <FormControlLabel
          key={flag}
          label={labels[flag]}
          control={
            <Checkbox
              checked={ticked.includes(flag)}
              onChange={(_event, checked) => {
                field.onChange(
                  FLAGS.filter((one) => (one === flag ? checked : ticked.includes(one))),
                );
              }}
              onBlur={field.onBlur}
            />
          }
        />
      ))}
      <FormHelperText>{help}</FormHelperText>
    </FormControl>
  );
}
