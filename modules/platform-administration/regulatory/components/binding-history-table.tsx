import type { ReactNode } from 'react';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import type { RegulatoryBinding } from '../binding-contract';
import { BINDING_STATUS_LABELS, packLabel, personLabel } from '../binding-rules';

export interface BindingHistoryRow {
  binding: RegulatoryBinding;
  /** The decision buttons for a binding awaiting one, or null: a row shows none otherwise. */
  actions: ReactNode | null;
}

interface BindingHistoryTableProps {
  rows: readonly BindingHistoryRow[];
  /** The caller's own user id, so its requests and decisions read "You". */
  callerId: string | null;
  /** Names of the people on the rows, by id; a person not here is shown as "Unnamed person". */
  names: ReadonlyMap<string, string>;
  /** Pack names by code; a code not here is shown alone. */
  packNames: ReadonlyMap<string, string>;
  /** The institution's zone, in which its instants are shown. */
  timeZone: string;
}

/** A binding's period: its start and end; a binding with no start is awaiting approval, or was never in force. */
function periodLabel(binding: RegulatoryBinding): string {
  if (binding.effectiveFrom === null) {
    return binding.status === 'PENDING_APPROVAL' ? 'From the business date' : '—';
  }
  const from = formatBusinessDate(binding.effectiveFrom, 'short');
  return binding.effectiveTo === null
    ? from
    : `${from} to ${formatBusinessDate(binding.effectiveTo, 'short')}`;
}

/**
 * An institution's pack history, newest request first. Keyboard-scrollable at a narrow width. Instants
 * are in the institution's zone; a person is "You", their name, a seed label or "Unnamed person".
 */
export function BindingHistoryTable({
  rows,
  callerId,
  names,
  packNames,
  timeZone,
}: BindingHistoryTableProps) {
  const showActions = rows.some((row) => row.actions !== null);
  const at = (iso: string) => {
    const when = formatInstant(iso, timeZone);
    return (
      <>
        <span style={{ display: 'block' }}>{when.date}</span>
        <span style={{ display: 'block' }}>{when.time}</span>
      </>
    );
  };
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Regulatory pack history table"
      sx={{ minHeight: 240 }}
    >
      <Table aria-label="Regulatory pack history" sx={{ minWidth: 960 }}>
        <TableHead>
          <TableRow>
            <TableCell>Pack</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Period</TableCell>
            <TableCell>Requested</TableCell>
            <TableCell>Decided</TableCell>
            <TableCell>Reason</TableCell>
            {showActions && <TableCell align="right">Decision</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ binding, actions }) => (
            <TableRow key={binding.id} hover>
              <TableCell>{packLabel(binding.regulatoryPackCode, packNames)}</TableCell>
              <TableCell>
                <StatusChip value={binding.status} label={BINDING_STATUS_LABELS[binding.status]} />
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{periodLabel(binding)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {at(binding.requestedAt)}
                <span style={{ display: 'block' }}>
                  {personLabel(binding.requestedBy, callerId, names)}
                </span>
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {binding.decidedAt === null ? (
                  <span style={{ display: 'block' }}>—</span>
                ) : (
                  at(binding.decidedAt)
                )}
                <span style={{ display: 'block' }}>
                  {personLabel(binding.decidedBy, callerId, names)}
                </span>
              </TableCell>
              <TableCell>
                <TruncatedText value={binding.decisionReason ?? '—'} maxWidth={260} />
              </TableCell>
              {showActions && <TableCell align="right">{actions}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
