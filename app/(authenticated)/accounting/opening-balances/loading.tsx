import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';

/** The opening balances list's route-level loading state: a table-shaped placeholder, announced once. */
export default function Loading() {
  return (
    <Paper role="status" aria-live="polite" aria-label="Loading opening balances" sx={{ p: 3 }}>
      <Box sx={{ display: 'grid', gap: 2 }}>
        {Array.from({ length: 8 }, (_, row) => (
          <Skeleton key={row} variant="rounded" height={32} />
        ))}
      </Box>
    </Paper>
  );
}
