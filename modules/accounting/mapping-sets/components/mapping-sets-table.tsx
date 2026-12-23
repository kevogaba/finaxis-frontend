import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import type { MappingSet } from '../mapping-contract';
import { MappingSetStatusChip } from './mapping-set-status-chip';

/** One page of mapping sets, by code. The region scrolls sideways at 375 px. */
export function MappingSetsTable({ sets }: { sets: readonly MappingSet[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Account mapping sets table">
      <Table aria-label="Account mapping sets" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Code</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Description</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {sets.map((set) => (
            <TableRow key={set.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/mapping-sets/${set.id}`}
                  variant="body2"
                  noWrap
                  title={set.code}
                  sx={{ display: 'block', maxWidth: 220, fontFamily: 'monospace', fontWeight: 700 }}
                >
                  {set.code}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <TruncatedText value={set.name} maxWidth={260} />
              </TableCell>
              <TableCell>
                <TruncatedText value={set.description ?? '—'} maxWidth={320} />
              </TableCell>
              <TableCell>
                <MappingSetStatusChip status={set.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
