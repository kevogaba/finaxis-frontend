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
import { OPEN_ENDED } from '@/modules/administration/regulatory-profile/profile-rules';
import type { RegulatoryPackVersion } from '../pack-contract';
import { PACK_VERSION_STATUS_LABELS } from '../pack-rules';

/**
 * A pack's versions, newest version number first. The number links to the version's record. An open
 * end date reads "Open", and a change summary wraps rather than truncates.
 */
export function PackVersionTable({
  packId,
  versions,
}: {
  packId: string;
  versions: readonly RegulatoryPackVersion[];
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Pack versions table">
      <Table size="small" aria-label="Pack versions" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Version</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Effective from</TableCell>
            <TableCell>Effective to</TableCell>
            <TableCell>Change summary</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {versions.map((version) => (
            <TableRow key={version.id} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={`/platform-admin/regulatory-packs/${packId}/versions/${version.id}`}
                  variant="body2"
                  noWrap
                  sx={{ fontWeight: 700 }}
                >
                  {`Version ${version.versionNumber}`}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <StatusChip
                  value={version.status}
                  label={PACK_VERSION_STATUS_LABELS[version.status]}
                />
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(version.effectiveFrom, 'short')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {version.effectiveTo === null
                  ? OPEN_ENDED
                  : formatBusinessDate(version.effectiveTo, 'short')}
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{version.changeSummary}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
