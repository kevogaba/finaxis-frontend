'use client';

import { Controller, type Control, type UseFormTrigger } from 'react-hook-form';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import type { AppropriationFormValues } from '../appropriation-form-schema';
import type { TransferAccount } from '../transfer-account';

export const UNSUITABLE = "This account can't take a transfer any more. Choose another.";
const UNREAD = "We couldn't read this account. It's kept as it is unless you choose another.";

interface ReserveAccountFieldProps {
  control: Control<AppropriationFormValues>;
  trigger: UseFormTrigger<AppropriationFormValues>;
  name: 'dividendAccountId' | `transfers.${number}.accountId`;
  label: string;
  help?: string;
  accounts: readonly TransferAccount[];
}

/** The equity account a line goes to. A draft's own account stays listed when it no longer fits. */
export function ReserveAccountField({
  control,
  trigger,
  name,
  label,
  help,
  accounts,
}: ReserveAccountFieldProps) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const chosen = accounts.find((account) => account.id === field.value) ?? null;
        const message =
          fieldState.error?.message ?? (chosen?.state === 'unsuitable' ? UNSUITABLE : undefined);
        return (
          <Autocomplete
            options={accounts}
            value={chosen}
            onChange={(_event, account) => {
              field.onChange(account?.id ?? '');
              void trigger(name);
            }}
            getOptionLabel={(account) => account.label}
            getOptionDisabled={(account) => account.state !== 'available'}
            isOptionEqualToValue={(account, selected) => account.id === selected.id}
            noOptionsText="No equity account in the chart can take a transfer."
            renderInput={(params) => (
              <TextField
                {...params}
                label={label}
                inputRef={field.ref}
                onBlur={field.onBlur}
                error={message !== undefined}
                helperText={message ?? (chosen?.state === 'unread' ? UNREAD : help)}
              />
            )}
          />
        );
      }}
    />
  );
}
