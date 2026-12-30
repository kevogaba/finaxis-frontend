import { StatusChip } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import type { CurrentRules } from '../deposit-product-rules';

/** Whether members can save in a product now, and whether a change to it waits. */
export function ProductStatus({ current }: { current: CurrentRules }) {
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
