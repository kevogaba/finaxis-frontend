'use client';

import { Controller, type Control, type UseFormTrigger } from 'react-hook-form';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import type { AppropriationFormValues } from '../appropriation-form-schema';
import type { TransferAccount } from '../transfer-account';

export const UNSUITABLE = "This account can't take a transfer any more. Choose another.";
const UNREAD = "We couldn't read this account. It's kept as it is unless you choose another.";

interface TransferFieldsProps {
  control: Control<AppropriationFormValues>;
  trigger: UseFormTrigger<AppropriationFormValues>;
  index: number;
  accounts: readonly TransferAccount[];
  pending: boolean;
  onRemove: () => void;
}

/** One transfer: the reserve it goes to, and how much. */
export function TransferFields({
  control,
  trigger,
  index,
  accounts,
  pending,
  onRemove,
}: TransferFieldsProps) {
  const number = index + 1;
  return (
    <Box
      role="group"
      aria-label={`Transfer ${number}`}
      sx={{ display: 'grid', gap: 3, p: 4, border: 1, borderColor: 'divider', borderRadius: 2 }}
    >
      <Box
        sx={{
          display: 'grid',
          gap: 3,
          alignItems: 'start',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 2fr) minmax(0, 1fr)' },
        }}
      >
        <Controller
          name={`transfers.${index}.accountId`}
          control={control}
          render={({ field, fieldState }) => {
            const chosen = accounts.find((account) => account.id === field.value) ?? null;
            const message =
              fieldState.error?.message ??
              (chosen?.state === 'unsuitable' ? UNSUITABLE : undefined);
            return (
              <Autocomplete
                options={accounts}
                value={chosen}
                onChange={(_event, account) => {
                  field.onChange(account?.id ?? '');
                  void trigger(`transfers.${index}.accountId`);
                }}
                getOptionLabel={(account) => account.label}
                getOptionDisabled={(account) => account.state !== 'available'}
                isOptionEqualToValue={(account, selected) => account.id === selected.id}
                noOptionsText="No equity account in the chart can take a transfer."
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label={`Reserve account ${number}`}
                    inputRef={field.ref}
                    onBlur={field.onBlur}
                    error={message !== undefined}
                    helperText={message ?? (chosen?.state === 'unread' ? UNREAD : undefined)}
                  />
                )}
              />
            );
          }}
        />
        <Controller
          name={`transfers.${index}.amount`}
          control={control}
          render={({ field: { ref, ...field }, fieldState }) => (
            <TextField
              {...field}
              inputRef={ref}
              label={`Amount ${number}`}
              error={Boolean(fieldState.error)}
              helperText={fieldState.error?.message}
              slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
            />
          )}
        />
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button
          size="small"
          color="error"
          startIcon={<DeleteOutlined />}
          aria-label={`Remove transfer ${number}`}
          disabled={pending}
          onClick={onRemove}
        >
          Remove
        </Button>
      </Box>
    </Box>
  );
}
