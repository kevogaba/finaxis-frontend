import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { formatDecimal, trimToFractionDigits } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import type { CloseEvidence } from '../fiscal-contract';

interface CloseEvidenceCardProps {
  /** The evidence of the latest close, or `null` when the period was never closed. */
  evidence: CloseEvidence | null;
}

const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

/** A decimal total, grouped, without the zeros the platform's scale of 6 adds. Never rounded. */
function Total({ value }: { value: string }) {
  return (
    <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
      {formatDecimal(trimToFractionDigits(value, 2))}
    </Box>
  );
}

/**
 * The close evidence (Assumption 8): a `204` from the backend is "never closed", not an error. The
 * totals carry no currency, so none is shown beside them.
 */
export function CloseEvidenceCard({ evidence }: CloseEvidenceCardProps) {
  if (evidence === null) {
    return (
      <SectionCard title="Close evidence">
        <Box sx={{ px: 4.5, py: 4.5 }}>
          <Typography sx={{ color: 'text.secondary' }}>
            This period has never been closed.
          </Typography>
        </Box>
      </SectionCard>
    );
  }
  const items: DescriptionItem[] = [
    {
      label: 'Period',
      value: `${formatBusinessDate(evidence.periodStart, 'short')} – ${formatBusinessDate(evidence.periodEnd, 'short')}`,
    },
    { label: 'Business date at close', value: formatBusinessDate(evidence.businessDate, 'short') },
    { label: 'Debit total', value: <Total value={evidence.debitTotal} /> },
    { label: 'Credit total', value: <Total value={evidence.creditTotal} /> },
    { label: 'Accounts moved', value: String(evidence.accountsMoved) },
    { label: 'Accounts revalued', value: String(evidence.accountsRevalued) },
    { label: 'Closed before the period ended', value: yesNo(evidence.periodEndOverridden) },
  ];
  return (
    <SectionCard title="Close evidence">
      <DescriptionList items={items} />
    </SectionCard>
  );
}
