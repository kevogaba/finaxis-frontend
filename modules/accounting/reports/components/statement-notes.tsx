import Alert from '@mui/material/Alert';
import Typography from '@mui/material/Typography';
import type { StatementDates } from '../classified-contract';
import { coverageNote } from '../report-comparison';

/** What a reader must know before the figures: how the opening balances cut either year short. */
export function CoverageNotes({ years }: { years: readonly StatementDates[] }) {
  return years.map((dates) => {
    const note = coverageNote(dates);
    return (
      note !== null && (
        <Alert key={dates.fromDate} severity="info" role="note">
          {note}
        </Alert>
      )
    );
  });
}

/** Said under a compared statement: a line changed since then moves the earlier figures too. */
export function CurrentLinesNote() {
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
      Both years use the lines your accounts have today.
    </Typography>
  );
}
