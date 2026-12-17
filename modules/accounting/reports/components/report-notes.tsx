import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';

interface ReportNotesProps {
  notes: readonly string[];
}

/** The notes a report shows under its toolbar (R3): one info note each, in order. */
export function ReportNotes({ notes }: ReportNotesProps) {
  if (notes.length === 0) return null;
  return (
    <Box sx={{ display: 'grid', gap: 1.5, px: 4, pt: 3 }}>
      {notes.map((text) => (
        <Alert key={text} severity="info" role="note">
          {text}
        </Alert>
      ))}
    </Box>
  );
}
