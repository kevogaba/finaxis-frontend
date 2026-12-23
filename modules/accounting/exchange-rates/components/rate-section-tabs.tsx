import { RecordTabs } from '@/components/data-display/record-tabs';
import { RATES_PATH } from '../rate-rules';
import { TOLERANCES_PATH } from '../tolerance-rules';

/** Rates and Tolerances, shown on both lists: one view permission covers the two. */
export function RateSectionTabs() {
  return (
    <RecordTabs
      label="Exchange rates sections"
      tabs={[
        { href: RATES_PATH, label: 'Rates' },
        { href: TOLERANCES_PATH, label: 'Tolerances' },
      ]}
    />
  );
}
