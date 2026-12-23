import { StatusChip } from '@/components/data-display/status-chip';
import {
  EXCHANGE_RATE_STATUSES,
  EXCHANGE_RATE_TOLERANCE_STATUSES,
  exchangeRateTone,
  labelFor,
} from '../../reference-data';

/** An exchange rate's status as a chip; an unknown status reads `Unknown (CODE)`, neutral. */
export function ExchangeRateStatusChip({ status }: { status: string }) {
  return (
    <StatusChip
      value={status}
      label={labelFor(EXCHANGE_RATE_STATUSES, status)}
      tone={exchangeRateTone(status)}
    />
  );
}

/** A tolerance's status, in the same tones. */
export function ToleranceStatusChip({ status }: { status: string }) {
  return (
    <StatusChip
      value={status}
      label={labelFor(EXCHANGE_RATE_TOLERANCE_STATUSES, status)}
      tone={exchangeRateTone(status)}
    />
  );
}
