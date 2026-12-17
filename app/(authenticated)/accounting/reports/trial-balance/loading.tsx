import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';

/** The trial balance's route-level loading state: a toolbar-shaped and a table-shaped placeholder. */
export default function Loading() {
  return (
    <Paper role="status" aria-live="polite" aria-label="Loading trial balance" sx={{ p: 3 }}>
      <Box sx={{ display: 'grid', gap: 2 }}>
        <Skeleton variant="rounded" height={56} />
        <Skeleton variant="rounded" height={320} />
      </Box>
    </Paper>
  );
}
