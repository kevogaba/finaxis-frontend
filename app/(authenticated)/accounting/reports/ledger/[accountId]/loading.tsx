import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';

/** The account ledger's route-level loading state: a toolbar and table-shaped placeholders. */
export default function Loading() {
  return (
    <Paper role="status" aria-live="polite" aria-label="Loading ledger" sx={{ p: 3 }}>
      <Box sx={{ display: 'grid', gap: 2 }}>
        <Skeleton variant="rounded" height={56} />
        {Array.from({ length: 8 }, (_, row) => (
          <Skeleton key={row} variant="rounded" height={40} />
        ))}
      </Box>
    </Paper>
  );
}
