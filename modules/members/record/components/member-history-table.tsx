import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { formatInstant, shortId } from '@/lib/format';
import { transitionLabel } from '../../applications/acts';
import type { MemberTransition } from '../member-record-contract';

/** What happened to the member since they applied, the newest first. */
export function MemberHistoryTable({
  entries,
  actorNames,
  timeZone,
}: {
  entries: readonly MemberTransition[];
  /** The platform names nobody (MG-22): an actor this reader can't look up is their short id. */
  actorNames: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="History table">
      <Table aria-label="History" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>When ({timeZone})</TableCell>
            <TableCell>What happened</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>By</TableCell>
            <TableCell>Reason</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {entries.map((entry) => {
            const when = formatInstant(entry.occurredAt, timeZone);
            return (
              <TableRow key={entry.id} hover>
                <TableCell>
                  <Typography variant="body2">{when.date}</Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {when.time}
                  </Typography>
                </TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{transitionLabel(entry.transition)}</TableCell>
                <TableCell>
                  {humanizeEnum(entry.fromStatus)} → {humanizeEnum(entry.toStatus)}
                </TableCell>
                <TableCell sx={{ overflowWrap: 'anywhere' }}>
                  {entry.actorId === null
                    ? 'System'
                    : (actorNames.get(entry.actorId) ?? shortId(entry.actorId))}
                </TableCell>
                {/* Whole, never cut: it is why something was refused. */}
                <TableCell sx={{ maxWidth: 320, overflowWrap: 'anywhere' }}>
                  {entry.reason ?? '—'}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
