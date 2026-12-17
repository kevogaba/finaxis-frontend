import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Form from 'next/form';

export const FIND_JOURNAL_HREF = '/accounting/journals/find';

interface JournalNumberJumpProps {
  /** The number to show in the field, e.g. the one a refused lookup named. */
  defaultValue?: string;
  /** A sentence for the field when the lookup failed; it is linked to the field for assistive tech. */
  error?: string;
}

/**
 * The entry-number jump (R15): a plain GET form to the find page, so a number is a navigation and
 * never a list query. Server Component; the browser needs nothing beyond `next/form`.
 */
export function JournalNumberJump({ defaultValue, error }: JournalNumberJumpProps) {
  return (
    <Form action={FIND_JOURNAL_HREF} className="flex items-start gap-3">
      <TextField
        id="journal-number"
        name="number"
        label="Entry number"
        defaultValue={defaultValue ?? ''}
        error={Boolean(error)}
        helperText={error}
        sx={{ width: 200 }}
        slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]*' } }}
      />
      <Button type="submit" variant="outlined" sx={{ mt: 1 }}>
        Go
      </Button>
    </Form>
  );
}
