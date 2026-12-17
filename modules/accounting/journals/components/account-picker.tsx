'use client';

import { Controller, type Control, type UseFormTrigger } from 'react-hook-form';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import type { AccountOption } from '../account-options';
import type { JournalFormValues } from '../journal-form-schema';

/** A line's account field, by its position in the lines array. */
export type AccountFieldName = `lines.${number}.accountId`;

/**
 * The bound the chart read sets (AG-8: five pages of 100, `account-options.ts`). This file is a client
 * module, so it states the figure rather than importing the server-only read.
 */
const TRUNCATED_NOTE =
  'Not every account of the chart is listed here. If an account is missing, ask for an account search (AG-8).';

interface AccountPickerProps {
  control: Control<JournalFormValues>;
  trigger: UseFormTrigger<JournalFormValues>;
  name: AccountFieldName;
  label: string;
  options: readonly AccountOption[];
  truncated: boolean;
  /** Told the chosen account, so the line can take its currency (R8) before the form validates. */
  onChoose?: (option: AccountOption | null) => void;
}

/** The option's label: its code and name, with a note on an account the picker does not offer. */
function optionLabel(option: AccountOption): string {
  const base = `${option.code} · ${option.name}`;
  return option.available ? base : `${base} (not available for new lines)`;
}

/** Matches the code or the name, case-insensitively. */
function matches(option: AccountOption, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  return option.code.toLowerCase().includes(needle) || option.name.toLowerCase().includes(needle);
}

/**
 * A journal line's account: an Autocomplete under React Hook Form. A choice is validated at once, so
 * its error clears with the fix; the rest of the form validates on Continue.
 */
export function AccountPicker({
  control,
  trigger,
  name,
  label,
  options,
  truncated,
  onChoose,
}: AccountPickerProps) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Autocomplete
          options={options}
          value={options.find((option) => option.id === field.value) ?? null}
          onChange={(_event, option) => {
            onChoose?.(option);
            field.onChange(option?.id ?? '');
            void trigger(name);
          }}
          getOptionLabel={optionLabel}
          getOptionDisabled={(option) => !option.available}
          isOptionEqualToValue={(option, selected) => option.id === selected.id}
          filterOptions={(list, { inputValue }) =>
            list.filter((option) => matches(option, inputValue))
          }
          renderInput={(params) => (
            <TextField
              {...params}
              label={label}
              inputRef={field.ref}
              onBlur={field.onBlur}
              error={Boolean(fieldState.error)}
              helperText={fieldState.error?.message ?? (truncated ? TRUNCATED_NOTE : undefined)}
            />
          )}
        />
      )}
    />
  );
}
