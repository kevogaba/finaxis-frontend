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
import { formatBusinessDate } from '@/lib/format';
import type { Policy } from '../policy-contract';
import { decidersSummary, policyPath } from '../policy-rules';

/** Every version of the approval rules, by code and then the newest first. */
export function PolicyTable({ policies }: { policies: readonly Policy[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Approval rules table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Approval rules" sx={{ minWidth: 900 }}>
        <TableHead>
          <TableRow>
            <TableCell>Rules</TableCell>
            <TableCell>Who decides</TableCell>
            <TableCell>From</TableCell>
            <TableCell>To</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {policies.map((policy) => (
            <TableRow key={policy.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={policyPath(policy.id)}
                  variant="body2"
                  noWrap
                  title={policy.name}
                  sx={{ display: 'block', maxWidth: 260, fontWeight: 700 }}
                >
                  {policy.name}
                  <LinkPendingIndicator />
                </Link>
                <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>
                  {policy.code}, version {policy.versionNumber}
                </Typography>
              </TableCell>
              <TableCell>
                {decidersSummary(policy).map((line, index) => (
                  <Typography key={index} variant="body2">
                    {line}
                  </Typography>
                ))}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(policy.effectiveFrom, 'short')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {policy.effectiveTo === null
                  ? '—'
                  : formatBusinessDate(policy.effectiveTo, 'short')}
              </TableCell>
              <TableCell>
                <StatusChip value={policy.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
