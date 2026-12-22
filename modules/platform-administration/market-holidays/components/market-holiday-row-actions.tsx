'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { cancelMarketHoliday, renameMarketHoliday } from '../market-holiday-actions';
import { holidayNameProblem } from '../market-holiday-rules';

export interface MarketHolidayRowActionsProps {
  holidayId: string;
  name: string;
  /** The market as the list shows it (`KE · Kenya`), named in both dialogs. */
  marketLabel: string;
  /** The holiday's date as the list shows it, named in both dialogs. */
  dateLabel: string;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * A rename and a cancel for one ACTIVE holiday, each in its own confirm dialog. Each button and
 * dialog names the holiday (its name, market and date), so a row is never ambiguous to a screen
 * reader. The name field sits inside the rename dialog's form, so its value is what the action
 * reads. A name the platform would refuse disables Save and says why.
 */
export function MarketHolidayRowActions({
  holidayId,
  name,
  marketLabel,
  dateLabel,
  contextOrganisationId,
}: MarketHolidayRowActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<'rename' | 'cancel' | null>(null);
  const [draft, setDraft] = useState(name);
  const problem = holidayNameProblem(draft);
  const record = `${name}, ${marketLabel}, ${dateLabel}`;
  const close = () => {
    setOpen(null);
  };

  return (
    <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
      <Button
        size="small"
        aria-label={`Rename ${name}`}
        onClick={() => {
          setDraft(name);
          setOpen('rename');
        }}
      >
        Rename
      </Button>
      <Button
        size="small"
        color="error"
        aria-label={`Cancel holiday ${name}`}
        onClick={() => {
          setOpen('cancel');
        }}
      >
        Cancel holiday
      </Button>
      <ConfirmDialog
        open={open === 'rename'}
        title="Rename this holiday?"
        description={`${record}. The new name shows in the list at once. The holiday's date, market and source stay as they are.`}
        confirmLabel="Save name"
        confirmDisabled={problem !== null}
        action={renameMarketHoliday}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify('Holiday renamed');
        }}
      >
        <input type="hidden" name="holidayId" value={holidayId} />
        <TextField
          name="name"
          label="Holiday name"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          required
          fullWidth
          margin="normal"
          error={problem !== null}
          helperText={problem ?? 'Up to 200 characters.'}
          slotProps={{ htmlInput: { maxLength: 400 } }}
        />
      </ConfirmDialog>
      <ConfirmDialog
        open={open === 'cancel'}
        title="Cancel this holiday?"
        description={`${record}. It stays in the list as cancelled, so the record of it is kept, and it is no longer a public holiday for this market.`}
        confirmLabel="Cancel holiday"
        tone="error"
        action={cancelMarketHoliday}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify('Holiday cancelled');
        }}
      >
        <input type="hidden" name="holidayId" value={holidayId} />
      </ConfirmDialog>
    </Box>
  );
}
