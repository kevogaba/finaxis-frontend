import Alert from '@mui/material/Alert';
import { DescriptionList } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import type { Loaded } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import type { EarlyEnding } from '../term-contract';
import { endingItems, endingProblem } from '../term-rules';

/** What the member would get if the deposit ended today, for whoever asks and whoever approves. */
export function EarlyEndingCard({ read }: { read: Loaded<EarlyEnding> }) {
  const problem = read.ok ? endingProblem(read.value) : null;
  return (
    <SectionCard
      title="What the member would get today"
      description={
        read.ok
          ? `Worked out for ${formatBusinessDate(read.value.asOf, 'short')}. It is worked out again on the day it is approved.`
          : undefined
      }
    >
      {problem !== null && (
        <Alert severity="warning" role="note" sx={{ mx: 4.5, mb: 2 }}>
          {problem}
        </Alert>
      )}
      {read.ok ? (
        <DescriptionList items={endingItems(read.value)} />
      ) : (
        <ErrorState problem={read.problem} />
      )}
    </SectionCard>
  );
}
