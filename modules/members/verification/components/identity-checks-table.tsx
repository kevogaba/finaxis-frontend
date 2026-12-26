import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatInstant, shortId } from '@/lib/format';
import type { IdentityCheck } from '../verification-contract';
import { checkSource, documentLabel } from '../verification-rules';

/** The checks of one number, the newest first. */
export function IdentityChecksTable({
  checks,
  actorNames,
  timeZone,
}: {
  checks: readonly IdentityCheck[];
  /** The platform names nobody (MG-22): a checker this reader can't look up is their short id. */
  actorNames: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Checks table">
      <Table aria-label="Checks" sx={{ minWidth: 680 }}>
        <TableHead>
          <TableRow>
            <TableCell>When ({timeZone})</TableCell>
            <TableCell>Result</TableCell>
            <TableCell>Document seen</TableCell>
            <TableCell>How</TableCell>
            <TableCell>By</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {checks.map((check) => {
            const when = formatInstant(check.verifiedAt, timeZone);
            return (
              <TableRow key={check.id} hover>
                <TableCell>
                  <Typography variant="body2">{when.date}</Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {when.time}
                  </Typography>
                </TableCell>
                <TableCell sx={{ fontWeight: 700 }}>
                  {check.outcome === 'VERIFIED' ? 'Verified' : 'Not verified'}
                </TableCell>
                <TableCell>
                  {check.documentSeen ? documentLabel(check.documentSeen) : '—'}
                </TableCell>
                <TableCell sx={{ maxWidth: 260, overflowWrap: 'anywhere' }}>
                  {checkSource(check.source, check.fallbackReason)}
                  {check.externalReference && (
                    <Typography
                      variant="caption"
                      sx={{ display: 'block', color: 'text.secondary' }}
                    >
                      Reference {check.externalReference}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={{ overflowWrap: 'anywhere' }}>
                  {actorNames.get(check.verifiedBy) ?? shortId(check.verifiedBy)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
