import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import type { Figure } from '../my-till-rules';

/** The day in a few figures, each a labelled group. */
export function DayFigures({ figures }: { figures: readonly Figure[] }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gap: 4,
        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
      }}
    >
      {figures.map(({ id, label, amount, caption }) => (
        <Paper key={id} role="group" aria-labelledby={`figure-${id}`} sx={{ p: 4, minWidth: 0 }}>
          <Typography
            id={`figure-${id}`}
            variant="body2"
            sx={{ color: 'text.secondary', fontWeight: 600 }}
          >
            {label}
          </Typography>
          <Typography
            component="p"
            variant="h3"
            sx={{ my: 1, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}
          >
            {amount}
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {caption}
          </Typography>
        </Paper>
      ))}
    </Box>
  );
}
