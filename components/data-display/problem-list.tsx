import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

/** Everything the next step would be refused for, as sentences. */
export function ProblemList({ messages }: { messages: readonly string[] }) {
  return (
    <Box
      component="ul"
      aria-label="What stands in the way"
      sx={{ listStyle: 'disc', m: 0, pl: 5, display: 'grid', gap: 1 }}
    >
      {[...new Set(messages)].map((message) => (
        <Typography key={message} component="li" variant="body2">
          {message}
        </Typography>
      ))}
    </Box>
  );
}
