import { StatusChip, type StatusTone } from '@/components/data-display/status-chip';
import type { FiscalYear } from '../fiscal-contract';

type YearStatus = FiscalYear['status'];

/**
 * The year's derived status (R8): `FiscalYearStatusResponse` is not an enum, so the chip reads the
 * booleans in order. Locked wins over closed, closed over not fully divided.
 */
function yearStatusView(status: YearStatus): { value: string; label: string; tone: StatusTone } {
  if (status.locked) return { value: 'LOCKED', label: 'Locked', tone: 'default' };
  if (status.closed) return { value: 'CLOSED', label: 'Closed', tone: 'warning' };
  if (!status.fullyDivided) {
    return { value: 'NOT_FULLY_DIVIDED', label: 'Not fully divided', tone: 'info' };
  }
  return { value: 'IN_PROGRESS', label: 'In progress', tone: 'success' };
}

interface FiscalYearStatusChipProps {
  status: YearStatus;
}

/** A fiscal year's status chip. Server-Component-safe: it takes the status object only. */
export function FiscalYearStatusChip({ status }: FiscalYearStatusChipProps) {
  const view = yearStatusView(status);
  return <StatusChip value={view.value} label={view.label} tone={view.tone} />;
}
