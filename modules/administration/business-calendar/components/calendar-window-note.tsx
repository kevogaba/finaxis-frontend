import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';

/** The window's end falls before its start: the platform would refuse it (400), so it is said here. */
export function CalendarWindowNote() {
  return (
    <Box sx={{ px: 4, py: 3 }}>
      <Alert severity="error">The end date falls before the start date.</Alert>
    </Box>
  );
}
