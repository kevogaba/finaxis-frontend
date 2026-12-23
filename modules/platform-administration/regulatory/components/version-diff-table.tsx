import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import {
  formatParameterValue,
  parameterLabel,
} from '@/modules/administration/regulatory-profile/profile-rules';
import type { PackDifference } from '../pack-contract';
import { DIFF_KIND_LABELS } from '../pack-rules';

/** A value and its citation, one side of a difference; a missing side reads as a dash. */
function Side({ side }: { side: PackDifference['before'] }) {
  if (side === null) return <span>—</span>;
  return (
    <Box>
      <Box>{formatParameterValue(side.value, side.valueType)}</Box>
      <Typography variant="caption" sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>
        {side.sourceCitation}
      </Typography>
    </Box>
  );
}

/**
 * The keys that differ from the previous version, each with its value and citation before and after.
 * Keyboard-scrollable at a narrow width; a citation wraps rather than truncates.
 */
export function VersionDiffTable({ differences }: { differences: readonly PackDifference[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Changes table">
      <Table size="small" aria-label="Changes from the previous version" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Parameter</TableCell>
            <TableCell>Change</TableCell>
            <TableCell>Before</TableCell>
            <TableCell>After</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {differences.map((difference) => (
            <TableRow key={difference.key}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                {parameterLabel(difference.key)}
              </TableCell>
              <TableCell>
                <StatusChip value={difference.kind} label={DIFF_KIND_LABELS[difference.kind]} />
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                <Side side={difference.before} />
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                <Side side={difference.after} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
