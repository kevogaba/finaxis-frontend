import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatInstant } from '@/lib/format';
import type { DataKeyVersion } from '../data-key-contract';
import { canDestroyVersion, DATA_KEY_STATUS_LABELS } from '../data-key-rules';
import { DestroyDataKeyAction } from './destroy-data-key-action';

interface DataKeyTableProps {
  versions: readonly DataKeyVersion[];
  /** Set for a holder of the rotate code: the institution whose versions they may destroy. */
  destroyFor?: { tenantId: string; tenantName: string; contextOrganisationId?: string };
}

/** A UTC instant as its date and time on two lines; an absent one is a dash. */
function utcCell(iso: string | null) {
  if (iso === null) return <span style={{ display: 'block' }}>—</span>;
  const when = formatInstant(iso, 'UTC');
  return (
    <>
      <span style={{ display: 'block' }}>{when.date}</span>
      <span style={{ display: 'block' }}>{when.time} UTC</span>
    </>
  );
}

/**
 * An institution's data-key versions, newest first. Every time is UTC, so the record reads the same
 * for every platform holder. The table carries no key material: a version is its number, status and
 * key-encryption key reference only.
 */
export function DataKeyTable({ versions, destroyFor }: DataKeyTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Data key versions table"
      sx={{ minHeight: 240 }}
    >
      <Table aria-label="Data key versions" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Version</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Algorithm</TableCell>
            <TableCell>Key-encryption key</TableCell>
            <TableCell>Activated</TableCell>
            <TableCell>Retired</TableCell>
            <TableCell>Destroyed</TableCell>
            <TableCell align="right">Items still encrypted</TableCell>
            {destroyFor && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {versions.map((version) => (
            <TableRow key={version.version} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>Version {version.version}</TableCell>
              <TableCell>
                <StatusChip value={version.status} label={DATA_KEY_STATUS_LABELS[version.status]} />
              </TableCell>
              <TableCell>{version.algorithm}</TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{version.kekReference}</TableCell>
              <TableCell>{utcCell(version.activatedAt)}</TableCell>
              <TableCell>{utcCell(version.retiredAt)}</TableCell>
              <TableCell>{utcCell(version.destroyedAt)}</TableCell>
              <TableCell align="right">{version.ciphertextCount.toLocaleString('en-GB')}</TableCell>
              {destroyFor && (
                <TableCell align="right">
                  <DestroyDataKeyAction
                    {...destroyFor}
                    version={version.version}
                    destroyable={canDestroyVersion(version)}
                  />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
