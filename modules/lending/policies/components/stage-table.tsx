import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { Stage } from '../policy-contract';
import {
  bandLabel,
  decides,
  flagsLabel,
  inOrder,
  peopleLabel,
  REJECTION_LABELS,
  STAGE_TYPE_LABELS,
} from '../policy-rules';

interface StageTableProps {
  /** Names the table, e.g. `Stages`. */
  label: string;
  stages: readonly Stage[];
  currencyCode: string;
}

/** Who decides, in the order an application meets them. Stages with one number are alternatives by
 * amount. */
export function StageTable({ label, stages, currencyCode }: StageTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Stage</TableCell>
            <TableCell>Amount</TableCell>
            <TableCell>Which loans</TableCell>
            <TableCell>How many people</TableCell>
            <TableCell>If somebody says no</TableCell>
            <TableCell>Past a failed check</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {inOrder(stages).map(({ stage, index }) => (
            <TableRow key={index}>
              <TableCell component="th" scope="row" sx={{ fontWeight: 650 }}>
                {stage.sequence}. {STAGE_TYPE_LABELS[stage.type]}
              </TableCell>
              <TableCell>{bandLabel(stage, currencyCode)}</TableCell>
              <TableCell>{flagsLabel(stage.flags)}</TableCell>
              <TableCell>{peopleLabel(stage)}</TableCell>
              <TableCell>{REJECTION_LABELS[stage.rejection]}</TableCell>
              <TableCell>
                {stage.override
                  ? 'Yes, with a reason'
                  : decides(stage.type)
                    ? 'No'
                    : 'It decides nothing'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
