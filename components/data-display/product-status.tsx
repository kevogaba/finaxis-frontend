import { StatusChip } from './status-chip';
import { formatBusinessDate } from '@/lib/format';

interface ProductStatusProps {
  /** The versions of a product's rules that matter now. */
  current: {
    inForce: object | null;
    next: { effectiveFrom: string } | null;
    pending: object | null;
  };
}

/** Whether a product is on offer now, and whether a change to it waits. */
export function ProductStatus({ current }: ProductStatusProps) {
  const { inForce, next, pending } = current;
  return (
    <>
      {inForce ? (
        <StatusChip value="ON_OFFER" label="On offer" tone="success" />
      ) : next ? (
        <StatusChip
          value="STARTS_LATER"
          label={`Starts ${formatBusinessDate(next.effectiveFrom, 'short')}`}
          tone="info"
        />
      ) : pending === null ? (
        <StatusChip value="RULES_NEEDED" label="Rules needed" tone="default" />
      ) : null}
      {pending && <StatusChip value="PENDING" label="New rules waiting" tone="warning" />}
    </>
  );
}
