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
import { formatBusinessDate, shortId } from '@/lib/format';
import type { OpeningBatch } from '../opening-contract';
import { OpeningStatusChip } from './opening-status-chip';

const DESCRIPTION_MAX_WIDTH = 320;

interface OpeningBatchesTableProps {
  batches: readonly OpeningBatch[];
  /** People's names by id; an id not in it shows a short id. */
  people: ReadonlyMap<string, string>;
  caption?: string;
}

/** The batches, newest first. Server Component; the date links to the record. */
export function OpeningBatchesTable({
  batches,
  people,
  caption = 'Opening balances',
}: OpeningBatchesTableProps) {
  const person = (id: string) => people.get(id) ?? `User ${shortId(id)}`;
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${caption} table`}>
      <Table aria-label={caption} sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Opening date</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Description</TableCell>
            <TableCell>Currency</TableCell>
            <TableCell>Prepared by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {batches.map((batch) => (
            <TableRow key={batch.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/opening-balances/${batch.id}`}
                  variant="body2"
                  sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  {formatBusinessDate(batch.openingDate, 'short')}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <OpeningStatusChip status={batch.status} />
              </TableCell>
              <TableCell>
                {batch.description === null ? (
                  '—'
                ) : (
                  <TruncatedText value={batch.description} maxWidth={DESCRIPTION_MAX_WIDTH} />
                )}
              </TableCell>
              <TableCell>{batch.functionalCurrencyCode}</TableCell>
              <TableCell>{person(batch.createdBy)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
