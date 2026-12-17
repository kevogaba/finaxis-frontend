import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';

/** The reports hub's route-level loading state: card-shaped placeholders, announced once. */
export default function Loading() {
  return (
    <Paper role="status" aria-live="polite" aria-label="Loading reports" sx={{ p: 3 }}>
      <Box sx={{ display: 'grid', gap: 2 }}>
        {Array.from({ length: 5 }, (_, row) => (
          <Skeleton key={row} variant="rounded" height={96} />
        ))}
      </Box>
    </Paper>
  );
}
