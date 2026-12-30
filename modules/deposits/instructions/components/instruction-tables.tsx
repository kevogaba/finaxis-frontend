import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import type { Instruction, InstructionRun } from '../instruction-contract';
import {
  FREQUENCY_LABELS,
  INSTRUCTION_STATUS,
  instructionPath,
  lastTime,
  RUN_STATUS,
  runNote,
  whatMoves,
} from '../instruction-rules';

const DAY = { whiteSpace: 'nowrap' } as const;
const day = (wire: string) => formatBusinessDate(wire, 'short');

/** What a member wants moved from the account, with when it is next and how the last time went. */
export function InstructionTable({
  accountId,
  currencyCode,
  instructions,
  accounts,
  lastRuns,
}: {
  accountId: string;
  currencyCode: string;
  instructions: readonly Instruction[];
  /** The names of the member's accounts, by id. */
  accounts: ReadonlyMap<string, string>;
  /** The newest due date of each; one that couldn't be read is left out. */
  lastRuns: ReadonlyMap<string, InstructionRun | null>;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Standing instructions table">
      <Table aria-label="Standing instructions" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>What</TableCell>
            <TableCell>When</TableCell>
            <TableCell>Next</TableCell>
            <TableCell>Last time</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {instructions.map((instruction) => {
            const { id, frequency, nextOn, status } = instruction;
            const { label, tone } = INSTRUCTION_STATUS[status];
            const run = lastRuns.get(id);
            const note = run ? runNote(run) : null;
            return (
              <TableRow key={id}>
                <TableCell component="th" scope="row">
                  <Link component={NextLink} href={instructionPath(accountId, id)}>
                    {whatMoves(instruction, currencyCode, accounts)}
                  </Link>
                </TableCell>
                <TableCell>{FREQUENCY_LABELS[frequency]}</TableCell>
                <TableCell sx={DAY}>{nextOn === null ? '—' : day(nextOn)}</TableCell>
                <TableCell>
                  {run === undefined ? 'Couldn’t be read' : lastTime(run)}
                  {note !== null && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {note}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <StatusChip value={status} label={label} tone={tone} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** What became of each of an instruction's days. */
export function InstructionRunTable({ runs }: { runs: readonly InstructionRun[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="History table">
      <Table aria-label="History" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Day</TableCell>
            <TableCell>Result</TableCell>
            <TableCell>Last tried on</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {runs.map((run) => {
            const { label, tone } = RUN_STATUS[run.status];
            const note = runNote(run);
            return (
              <TableRow key={run.id}>
                <TableCell component="th" scope="row" sx={DAY}>
                  {day(run.dueOn)}
                </TableCell>
                <TableCell>
                  <StatusChip value={run.status} label={label} tone={tone} />
                  {note !== null && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {note}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={DAY}>{day(run.triedOn)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
