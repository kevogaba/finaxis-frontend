import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatAmount } from '@/lib/accounting/money';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { Appropriation } from '../appropriation-contract';
import { AppropriationStatusChip } from './appropriation-status-chip';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface AppropriationsTableProps {
  appropriations: readonly Appropriation[];
  /** People's names by id; an id not in it shows a short id. */
  people: ReadonlyMap<string, string>;
  caption?: string;
}

/** The appropriations, newest first. Server Component; the year end links to the record. */
export function AppropriationsTable({
  appropriations,
  people,
  caption = 'Surplus appropriations',
}: AppropriationsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${caption} table`}>
      <Table aria-label={caption} sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Year end</TableCell>
            <TableCell>Status</TableCell>
            <TableCell sx={NUMERIC}>Surplus</TableCell>
            <TableCell>Posting date</TableCell>
            <TableCell>Prepared by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {appropriations.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/appropriations/${item.id}`}
                  variant="body2"
                  sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  {formatBusinessDate(item.yearEndDate, 'short')}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <AppropriationStatusChip status={item.status} />
              </TableCell>
              <TableCell sx={NUMERIC}>
                {formatAmount(item.netSurplus, item.functionalCurrencyCode)}
              </TableCell>
              <TableCell>{formatBusinessDate(item.postingDate, 'short')}</TableCell>
              <TableCell>
                {people.get(item.createdBy) ?? `User ${shortId(item.createdBy)}`}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
