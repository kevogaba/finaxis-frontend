import type { StatusTone } from '@/components/data-display/status-chip';
import type { InterestDayStatus } from './daily-interest-contract';

/** What became of a day's interest. */
export const DAY_STATUS: Record<InterestDayStatus, { label: string; tone: StatusTone }> = {
  RUNNING: { label: 'Being worked out', tone: 'info' },
  POSTED: { label: 'Recorded', tone: 'success' },
  PAYMENT_DUE: { label: 'Waiting to be paid', tone: 'warning' },
  PAID: { label: 'Paid to members', tone: 'success' },
};
