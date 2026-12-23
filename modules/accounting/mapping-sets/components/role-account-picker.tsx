'use client';

import { Controller, type Control, type UseFormTrigger } from 'react-hook-form';
import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import { shortId } from '@/lib/format';
import { canHoldRole, type AccountRole, type MappableAccount } from '../account-roles';
import type { MappingSetFormValues } from '../mapping-form-schema';

interface RoleAccountPickerProps {
  control: Control<MappingSetFormValues>;
  trigger: UseFormTrigger<MappingSetFormValues>;
  role: AccountRole;
  /** Every account the chart read holds; the picker offers those the role can take. */
  accounts: readonly MappableAccount[];
}

/** A stored account whose read failed: only its id is known. */
type Option = MappableAccount | { id: string; unread: true };

const optionLabel = (option: Option) =>
  'unread' in option
    ? `Account ${shortId(option.id)}`
    : `${option.code} · ${option.name} (${option.currencyCode})`;

const UNREAD =
  "We couldn't read this account. It's kept as it is unless you choose another or clear it.";

/** One role's account, or none. A stored account the role can no longer take stays visible and is
 * refused until another is chosen, as the platform would refuse it; one that couldn't be read stays
 * visible too, so a save never sends an account the form doesn't show. */
export function RoleAccountPicker({ control, trigger, role, accounts }: RoleAccountPickerProps) {
  const name = `accounts.${role.value}` as const;
  const suitable = accounts.filter((account) => canHoldRole(account, role));
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const found = accounts.find((account) => account.id === field.value);
        const unsuitable = found !== undefined && !canHoldRole(found, role);
        const unread = found === undefined && field.value !== '';
        const chosen: Option | null = found ?? (unread ? { id: field.value, unread: true } : null);
        const message =
          fieldState.error?.message ??
          (unsuitable
            ? "This account can't be used for this role any more. Choose another, or clear it."
            : undefined);
        return (
          <Autocomplete<Option>
            options={chosen && (unsuitable || unread) ? [chosen, ...suitable] : suitable}
            value={chosen}
            onChange={(_event, account) => {
              field.onChange(account?.id ?? '');
              void trigger('accounts');
            }}
            getOptionLabel={optionLabel}
            getOptionDisabled={(option) => 'unread' in option || !canHoldRole(option, role)}
            isOptionEqualToValue={(account, selected) => account.id === selected.id}
            noOptionsText="No account in the chart can hold this role."
            renderInput={(params) => (
              <TextField
                {...params}
                label={role.label}
                inputRef={field.ref}
                onBlur={field.onBlur}
                error={message !== undefined}
                helperText={message ?? (unread ? UNREAD : role.help)}
              />
            )}
          />
        );
      }}
    />
  );
}
