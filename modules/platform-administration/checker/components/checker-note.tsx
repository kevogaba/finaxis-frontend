import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { CheckerNote as Note, CheckerWindow } from '../checker-rules';

const SEVERITY = { open: 'info', closed: 'success', unknown: 'warning' } as const satisfies Record<
  CheckerWindow,
  string
>;

/** The platform-checker window above a tab's list (BG-02): an info note while a platform
 * administrator may act here, a note that says so once the institution has its own approvers, and
 * a warning when the window couldn't be checked, which leaves the actions offered (with the failed
 * read's reference, as `ErrorState` shows it). A note, not an alert: it is the page's state, not
 * news. Server-Component-safe. */
export function CheckerNote({ note }: { note: Note }) {
  return (
    // ListToolbar's inset, so the note lines up with the search field below it.
    <Box sx={{ px: 3.5, pt: 2.5 }}>
      <Alert severity={SEVERITY[note.window]} role="note">
        {note.lead && (
          <>
            <strong>{note.lead}</strong>{' '}
          </>
        )}
        {note.text}
        {note.reference && (
          <Typography variant="caption" component="p" sx={{ mt: 1 }}>
            Reference: {note.reference}
          </Typography>
        )}
      </Alert>
    </Box>
  );
}
