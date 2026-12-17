import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';

/** The balance sheet's route-level loading state: section-shaped placeholders, announced once. */
export default function Loading() {
  return (
    <Paper role="status" aria-live="polite" aria-label="Loading balance sheet" sx={{ p: 3 }}>
      <Box sx={{ display: 'grid', gap: 2 }}>
        <Skeleton variant="rounded" height={56} />
        {Array.from({ length: 3 }, (_, row) => (
          <Skeleton key={row} variant="rounded" height={160} />
        ))}
      </Box>
    </Paper>
  );
}
