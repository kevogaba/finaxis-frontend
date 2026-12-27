'use client';

import { Controller, type Control, type UseFormTrigger } from 'react-hook-form';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { AppropriationFormValues } from '../appropriation-form-schema';
import type { TransferAccount } from '../transfer-account';
import { ReserveAccountField } from './reserve-account-field';

interface TransferFieldsProps {
  control: Control<AppropriationFormValues>;
  trigger: UseFormTrigger<AppropriationFormValues>;
  index: number;
  accounts: readonly TransferAccount[];
  pending: boolean;
  onRemove: () => void;
}

interface TransferSummaryProps {
  index: number;
  account: string;
  amount: string;
  pending: boolean;
  onEdit: () => void;
  onRemove: () => void;
}

/** A transfer that isn't being changed. One at a time is, so the form never grows with them. */
export function TransferSummary({
  index,
  account,
  amount,
  pending,
  onEdit,
  onRemove,
}: TransferSummaryProps) {
  const number = index + 1;
  return (
    <Box
      role="group"
      aria-label={`Transfer ${number}`}
      sx={{ display: 'grid', gap: 2, p: 4, border: 1, borderColor: 'divider', borderRadius: 2 }}
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 2 }}>
        <Typography sx={{ overflowWrap: 'anywhere' }}>{account}</Typography>
        <Typography sx={{ fontWeight: 600 }}>{amount}</Typography>
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
        <Button
          size="small"
          startIcon={<EditOutlined />}
          aria-label={`Edit transfer ${number}`}
          disabled={pending}
          onClick={onEdit}
        >
          Edit
        </Button>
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
        <ReserveAccountField
          control={control}
          trigger={trigger}
          name={`transfers.${index}.accountId`}
          label={`Reserve account ${number}`}
          accounts={accounts}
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
