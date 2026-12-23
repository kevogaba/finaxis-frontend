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
import { countryLabel } from '@/modules/platform-administration/tenants/tenant-rules';
import type { RegulatoryPack } from '../pack-contract';
import { PACK_STATUS_LABELS } from '../pack-rules';

/**
 * The platform's packs, by pack code. The code links to the pack's record; a name wraps rather than
 * truncates, so a long name is read whole. Keyboard-scrollable at a narrow width.
 */
export function PackTable({ packs }: { packs: readonly RegulatoryPack[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Regulatory packs table">
      <Table size="small" aria-label="Regulatory packs" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Pack code</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Market</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {packs.map((pack) => (
            <TableRow key={pack.id} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={`/platform-admin/regulatory-packs/${pack.id}`}
                  variant="body2"
                  noWrap
                  sx={{ fontWeight: 700 }}
                >
                  {pack.packCode}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{pack.name}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{countryLabel(pack.marketCode)}</TableCell>
              <TableCell>
                <StatusChip value={pack.status} label={PACK_STATUS_LABELS[pack.status]} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
