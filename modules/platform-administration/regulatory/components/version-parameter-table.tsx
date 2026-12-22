import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import {
  formatParameterValue,
  parameterLabel,
} from '@/modules/administration/regulatory-profile/profile-rules';
import type { PackParameter } from '../pack-contract';
import { sortedPackParameters } from '../pack-rules';

/**
 * A version's parameters at their current revision, in key order. The platform returns them whole
 * (at most 100, by key), so the table is not paged. A value shows by its type; a citation wraps.
 */
export function VersionParameterTable({ parameters }: { parameters: readonly PackParameter[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Parameters table">
      <Table size="small" aria-label="Parameters" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Parameter</TableCell>
            <TableCell>Value</TableCell>
            <TableCell>Source</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {sortedPackParameters(parameters).map((parameter) => (
            <TableRow key={parameter.key}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                {parameterLabel(parameter.key)}
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                {formatParameterValue(parameter.value, parameter.valueType)}
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{parameter.sourceCitation}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
