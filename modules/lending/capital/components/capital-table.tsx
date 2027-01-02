import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, shortId } from '@/lib/format';
import { formatMoney } from '../../products/loan-product-rules';
import type { CapitalFigure } from '../capital-contract';
import { capitalPath } from '../capital-rules';

interface CapitalTableProps {
  figures: readonly CapitalFigure[];
  people: ReadonlyMap<string, string>;
}

/** Every figure, the latest date first. */
export function CapitalTable({ figures, people }: CapitalTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Core capital table">
      <Table aria-label="Core capital" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>As at</TableCell>
            <TableCell align="right">Core capital</TableCell>
            <TableCell>Where it comes from</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {figures.map((figure) => (
            <TableRow key={figure.id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={capitalPath(figure.id)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {formatBusinessDate(figure.asOf, 'short')}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {formatMoney(figure.amount, figure.currencyCode)}
              </TableCell>
              <TableCell sx={{ maxWidth: 320, overflowWrap: 'anywhere' }}>
                {figure.source}
              </TableCell>
              <TableCell>{people.get(figure.proposedBy) ?? shortId(figure.proposedBy)}</TableCell>
              <TableCell>
                <StatusChip value={figure.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
