import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';

/** The approvals route's loading state: a table-shaped placeholder, announced once. */
export default function Loading() {
  return (
    <Paper role="status" aria-live="polite" aria-label="Loading approvals" sx={{ p: 3 }}>
      <Box sx={{ display: 'grid', gap: 2 }}>
        {Array.from({ length: 6 }, (_, row) => (
          <Skeleton key={row} variant="rounded" height={32} />
        ))}
      </Box>
    </Paper>
  );
}
