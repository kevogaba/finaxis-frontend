import Link from '@mui/material/Link';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { formatInstant } from '@/lib/format';
import { Rows } from '../../loans/components/loan-record-tables';
import { formatMoney } from '../../products/loan-product-rules';
import type { Waiver } from '../waiver-contract';
import { WAIVER_LABELS, waiverPath } from '../waiver-rules';

/** What was asked to be waived of one loan. */
export function WaiverTable({
  waivers,
  people,
  timeZone,
}: {
  waivers: readonly Waiver[];
  people: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  return (
    <Rows
      label="Waivers"
      minWidth={640}
      head={[
        { label: 'What' },
        { label: 'Amount', amount: true },
        { label: 'Asked by' },
        { label: 'Asked on' },
        { label: 'Status' },
      ]}
      rows={waivers.map((waiver) => ({
        id: waiver.id,
        cells: [
          <Link key="what" component={NextLink} href={waiverPath(waiver.id)}>
            {WAIVER_LABELS[waiver.kind]}
          </Link>,
          formatMoney(waiver.amount, waiver.currencyCode),
          people.get(waiver.proposedBy) ?? 'Someone else',
          formatInstant(waiver.proposedAt, timeZone).date,
          <StatusChip key="status" value={waiver.status} />,
        ],
      }))}
    />
  );
}
