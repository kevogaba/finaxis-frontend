import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { Insider } from '../insider-contract';
import { endLabel, insiderPath, reasonLabel } from '../insider-rules';

interface InsiderTableProps {
  insiders: readonly Insider[];
  /** The members the reader can view, by id. */
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  /** The staff names of their logins, by id. */
  people: ReadonlyMap<string, string>;
}

/** The register, the newest entry first. */
export function InsiderTable({ insiders, members, people }: InsiderTableProps) {
  const nameOf = (id: string) => members.get(id)?.displayName ?? `Member ${shortId(id)}`;
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Insiders table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Insiders" sx={{ minWidth: 900 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Why</TableCell>
            <TableCell>Staff login</TableCell>
            <TableCell>Since</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {insiders.map((insider) => {
            const end = endLabel(insider.end);
            return (
              <TableRow key={insider.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={insiderPath(insider.id)}
                    variant="body2"
                    noWrap
                    title={nameOf(insider.memberId)}
                    sx={{ display: 'block', maxWidth: 260, fontWeight: 700 }}
                  >
                    {nameOf(insider.memberId)}
                    <LinkPendingIndicator />
                  </Link>
                  <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>
                    {members.get(insider.memberId)?.memberNumber ?? '—'}
                  </Typography>
                </TableCell>
                <TableCell>
                  {reasonLabel(
                    insider,
                    insider.relatedToId === null ? null : nameOf(insider.relatedToId),
                  )}
                </TableCell>
                <TableCell>
                  {insider.userId === null
                    ? 'None'
                    : (people.get(insider.userId) ?? shortId(insider.userId))}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {formatBusinessDate(insider.effectiveFrom, 'short')}
                  {end !== null && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {end}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <StatusChip value={insider.status} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
