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
import { formatBusinessDate } from '@/lib/format';
import type { LoanVersion } from '../loan-product-contract';
import { amountSummary, percent, rulesPath } from '../loan-product-rules';

/** A product's versions, the newest first. */
export function LoanVersionsTable({ versions }: { versions: readonly LoanVersion[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Versions table">
      <Table aria-label="Versions" sx={{ minWidth: 780 }}>
        <TableHead>
          <TableRow>
            <TableCell>Version</TableCell>
            <TableCell>From</TableCell>
            <TableCell>To</TableCell>
            <TableCell>Amount</TableCell>
            <TableCell align="right">Interest a year</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {versions.map((version) => (
            <TableRow key={version.id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={rulesPath(version.productId, version.id)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  Version {version.versionNumber}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(version.effectiveFrom, 'short')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {version.effectiveTo === null
                  ? 'Open'
                  : formatBusinessDate(version.effectiveTo, 'short')}
              </TableCell>
              <TableCell>{amountSummary(version.rules, version.currencyCode)}</TableCell>
              <TableCell align="right">{percent(version.rules.annualRate)}</TableCell>
              <TableCell>
                <StatusChip value={version.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
