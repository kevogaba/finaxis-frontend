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
import { formatBusinessDate } from '@/lib/format';
import type { VersionSummary } from '../posting-rule-contract';
import { windowLabel } from '../version-window';
import { VersionStatusChip } from './version-status-chip';

interface RuleVersionsTableProps {
  versions: readonly VersionSummary[];
  /** `dd-MM-yyyy`, or `null` when it can't be read: the column then gives the dates. */
  businessDate: string | null;
}

/** One page of a rule's versions, newest first. The status says how far it got; "In force" says
 * whether it answers for the business date. */
export function RuleVersionsTable({ versions, businessDate }: RuleVersionsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Versions table">
      <Table aria-label="Versions" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Version</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>In force</TableCell>
            <TableCell>First day</TableCell>
            <TableCell>Last day</TableCell>
            <TableCell>Description</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {versions.map((version) => (
            <TableRow key={version.id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={`/accounting/posting-rules/${version.ruleId}/versions/${version.id}`}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  Version {version.number}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <VersionStatusChip status={version.status} />
              </TableCell>
              <TableCell>{windowLabel(version, businessDate)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(version.effectiveFrom, 'short')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {version.effectiveTo === null
                  ? '—'
                  : formatBusinessDate(version.effectiveTo, 'short')}
              </TableCell>
              <TableCell>
                <TruncatedText value={version.description ?? '—'} maxWidth={260} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
