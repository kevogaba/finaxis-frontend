import TextField from '@mui/material/TextField';
import { OPENING_TEXT_MAX } from '../opening-contract';

interface OpeningDetailFieldsProps {
  fieldErrors: Partial<Record<string, string>>;
  /** ISO dates; `null` when creating, where the platform fills a blank date in. */
  initial: { openingDate: string; description: string } | null;
}

/** The opening date and description, shared by New and Edit details. */
export function OpeningDetailFields({ fieldErrors, initial }: OpeningDetailFieldsProps) {
  return (
    <>
      <TextField
        name="openingDate"
        label="Opening date"
        type="date"
        required={initial !== null}
        defaultValue={initial?.openingDate ?? ''}
        error={Boolean(fieldErrors.openingDate)}
        helperText={
          fieldErrors.openingDate ??
          (initial === null
            ? 'Must be before the business date. Leave it blank for the day before.'
            : 'Must be before the business date.')
        }
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <TextField
        name="description"
        label="Description (optional)"
        multiline
        minRows={2}
        defaultValue={initial?.description ?? ''}
        error={Boolean(fieldErrors.description)}
        helperText={fieldErrors.description ?? 'For example, where the figures come from.'}
        slotProps={{ htmlInput: { maxLength: OPENING_TEXT_MAX } }}
      />
    </>
  );
}
