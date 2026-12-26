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
import type { ShareTerms } from '../share-product-contract';
import { formatShareAmount, termsPath, type TermChange } from '../share-product-rules';

/** A product's versions, the newest first. */
export function ShareTermsTable({ versions }: { versions: readonly ShareTerms[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Terms table">
      <Table aria-label="Terms" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Version</TableCell>
            <TableCell>From</TableCell>
            <TableCell>To</TableCell>
            <TableCell align="right">Price of one share</TableCell>
            <TableCell align="right">Least a member holds</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {versions.map((version) => (
            <TableRow key={version.id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={termsPath(version.productId, version.id)}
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
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {formatShareAmount(version.parValue, version.currencyCode)}
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {formatShareAmount(version.minimumPaid, version.currencyCode)}
              </TableCell>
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

/** What approving a version changes, beside the approved terms. */
export function TermChangesTable({ changes }: { changes: readonly TermChange[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="What changes table">
      <Table aria-label="What changes" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Term</TableCell>
            <TableCell>Now</TableCell>
            <TableCell>After approval</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {changes.map(({ label, before, after }) => (
            <TableRow key={label}>
              <TableCell component="th" scope="row">
                {label}
              </TableCell>
              <TableCell>{before}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{after}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
