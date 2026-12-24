import Chip from '@mui/material/Chip';

export type StatusTone = 'success' | 'warning' | 'error' | 'info' | 'default';

const TONES: Record<string, StatusTone> = {
  ACTIVE: 'success',
  SUCCESS: 'success',
  COMPLETED: 'success',
  OPEN: 'success',
  APPROVED: 'success',
  PENDING: 'warning',
  PENDING_APPROVAL: 'warning',
  PENDING_ACTIVATION: 'warning',
  DRAFT: 'warning',
  INVITED: 'warning',
  QUEUED: 'warning',
  PROVISIONING: 'warning',
  PROVISIONING_IDP: 'warning',
  PROVISIONING_IDENTITY: 'warning',
  SUBMITTED: 'warning',
  UNDER_REVIEW: 'warning',
  DORMANT: 'warning',
  EXITING: 'warning',
  CLOSING: 'warning',
  DEACTIVATING: 'warning',
  DEPROVISIONING: 'warning',
  MEDIUM: 'warning',
  // Explicitly neutral: CLOSED is also business date's routine end-of-day state (plan 07), so it
  // must never read as an error; a terminal branch passes `tone` if it needs one.
  CLOSED: 'default',
  ARCHIVED: 'default',
  EXITED: 'default',
  WITHDRAWN: 'default',
  DEPRECATED: 'warning',
  SUSPENDED: 'error',
  REJECTED: 'error',
  REVOKED: 'error',
  DEACTIVATED: 'error',
  DEPROVISIONED: 'error',
  LOCKED: 'error',
  DISABLED: 'error',
  FAILURE: 'error',
  FAILED: 'error',
  DENIED: 'error',
  HIGH: 'error',
  CRITICAL: 'error',
};

export function statusTone(value: string): StatusTone {
  return TONES[value] ?? 'default';
}

/** Every status that waits on a second person's decision reads the same. */
const PENDING_DECISION = ['PENDING', 'AWAITING_APPROVAL'];

/** An enum in words. */
export function humanizeEnum(value: string): string {
  if (PENDING_DECISION.includes(value)) return 'Pending approval';
  const words = value.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface StatusChipProps {
  value: string;
  label?: string;
  tone?: StatusTone;
}

/** The prototype's status badge: a soft pill whose label always carries the meaning. */
export function StatusChip({ value, label, tone = statusTone(value) }: StatusChipProps) {
  return <Chip size="small" variant="soft" color={tone} label={label ?? humanizeEnum(value)} />;
}
