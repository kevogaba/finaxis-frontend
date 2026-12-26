import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Box from '@mui/material/Box';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import type { BylawVersion } from '../bylaw-contract';
import { formatFee, memberTypeNames, plural } from '../bylaw-rules';

/** The by-law versions with their values, highest number first. */
export function BylawDirectoryTable({ versions }: { versions: readonly BylawVersion[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="By-laws table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="By-laws" sx={{ minWidth: 1000 }}>
        <TableHead>
          <TableRow>
            <TableCell>Version</TableCell>
            <TableCell>From</TableCell>
            <TableCell>To</TableCell>
            <TableCell align="right">Entrance fee</TableCell>
            <TableCell align="right">Exit notice</TableCell>
            <TableCell align="right">Dormant after</TableCell>
            <TableCell>Member types</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {versions.map((version) => (
            <TableRow key={version.id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={`/admin/bylaws/${version.id}`}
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
                {formatFee(version.parameters.entranceFee)}
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {plural(version.parameters.exitNoticeDays, 'day')}
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {plural(version.parameters.dormancyMonths, 'month')}
              </TableCell>
              <TableCell>{memberTypeNames(version.parameters.allowedMemberTypes)}</TableCell>
              <TableCell>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                  <StatusChip value={version.status} />
                  {version.legalLimitBreaches.length > 0 && (
                    <StatusChip value="BEYOND_LAW" label="Beyond the law" tone="warning" />
                  )}
                </Box>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
