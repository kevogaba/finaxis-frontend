import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import type { SectionView } from '../change-rules';

function Lines({ lines, none }: { lines: readonly string[] | null; none: string }) {
  if (lines === null) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {none}
      </Typography>
    );
  }
  return lines.map((line, index) => (
    <Typography key={index} variant="body2" sx={{ overflowWrap: 'anywhere' }}>
      {line}
    </Typography>
  ));
}

/** What a change does to one section: what was there beside what comes, for each thing that differs. */
export function ChangeSection({
  view: { title, rows, kept },
  now,
}: {
  view: SectionView;
  /** The heading of the old side: "Now" while the change waits, and "Before" after. */
  now: string;
}) {
  return (
    <SectionCard title={title}>
      <TableContainer tabIndex={0} role="region" aria-label={`${title} table`}>
        <Table aria-label={title} sx={{ minWidth: 560, tableLayout: 'fixed' }}>
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: '28%' }}>What</TableCell>
              <TableCell>{now}</TableCell>
              <TableCell>Becomes</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map(({ label, before, after }, index) => (
              <TableRow key={index} sx={{ verticalAlign: 'top' }}>
                <TableCell sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{label}</TableCell>
                <TableCell>
                  <Lines lines={before} none="Not recorded" />
                </TableCell>
                <TableCell>
                  <Lines lines={after} none={before === null ? 'Not recorded' : 'Removed'} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {kept > 0 && (
        <Box sx={{ px: 4, py: 3 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {kept === 1 ? '1 other stays as it is.' : `${String(kept)} others stay as they are.`}
          </Typography>
        </Box>
      )}
    </SectionCard>
  );
}
