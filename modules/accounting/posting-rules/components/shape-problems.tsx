import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';

/** What must change before a draft can be submitted; nothing when the legs are sound. */
export function ShapeProblems({ problems }: { problems: readonly string[] }) {
  if (problems.length === 0) return null;
  return (
    <Alert severity="warning" role="status">
      <AlertTitle>Fix this before you submit the version</AlertTitle>
      <Box component="ul" sx={{ m: 0, pl: 4, listStyle: 'disc' }}>
        {problems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </Box>
    </Alert>
  );
}
