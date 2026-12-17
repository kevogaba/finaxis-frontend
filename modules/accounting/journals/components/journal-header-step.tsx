'use client';

import { Controller, type Control } from 'react-hook-form';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { JournalFormValues } from '../journal-form-schema';

type HeaderName =
  'title' | 'narrative' | 'externalReference' | 'transactionDate' | 'valueDate' | 'postingDate';

interface JournalHeaderStepProps {
  control: Control<JournalFormValues>;
  /** The branch the journal is recorded for, named read-only (R3); omitted on an edit. */
  branchLabel?: string;
}

/** Field groups stay a readable width on a wide screen, as the other wizards' do. */
const FIELD_GROUP = { maxWidth: 640, display: 'grid', gap: 4.5 } as const;

const DATE_HELPER = 'Blank: the business date when the journal is approved.';

interface HeaderFieldProps {
  control: Control<JournalFormValues>;
  name: HeaderName;
  label: string;
  helper?: string;
  required?: boolean;
  multiline?: boolean;
  type?: 'date';
  maxLength?: number;
}

function HeaderField({
  control,
  name,
  label,
  helper,
  required = false,
  multiline = false,
  type,
  maxLength,
}: HeaderFieldProps) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          label={label}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          inputRef={field.ref}
          required={required}
          multiline={multiline}
          minRows={multiline ? 3 : undefined}
          type={type}
          error={Boolean(fieldState.error)}
          helperText={fieldState.error?.message ?? helper}
          slotProps={{
            htmlInput: { maxLength },
            inputLabel: type === 'date' ? { shrink: true } : undefined,
          }}
        />
      )}
    />
  );
}

/** The header step (R3): title, reason, external reference, the branch and the three dates. */
export function JournalHeaderStep({ control, branchLabel }: JournalHeaderStepProps) {
  return (
    <Box sx={FIELD_GROUP}>
      {branchLabel !== undefined && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {`Branch: ${branchLabel}`}
        </Typography>
      )}
      <HeaderField control={control} name="title" label="Title" required maxLength={200} />
      <HeaderField
        control={control}
        name="narrative"
        label="Reason"
        required
        multiline
        maxLength={500}
      />
      <HeaderField
        control={control}
        name="externalReference"
        label="External reference"
        helper="Optional. Up to 100 characters."
        maxLength={100}
      />
      <HeaderField
        control={control}
        name="transactionDate"
        label="Transaction date"
        helper={DATE_HELPER}
        type="date"
      />
      <HeaderField
        control={control}
        name="valueDate"
        label="Value date"
        helper={DATE_HELPER}
        type="date"
      />
      <HeaderField
        control={control}
        name="postingDate"
        label="Posting date"
        helper={DATE_HELPER}
        type="date"
      />
    </Box>
  );
}
