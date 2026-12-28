import Box from '@mui/material/Box';
import { DescriptionList } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { carriedFor } from '../carry-rules';
import type { Loaded } from '@/lib/api/load';
import type { Carried, CarriedSubject } from '../carry-contract';
import { LeaveForTomorrow } from './leave-for-tomorrow';

/** On the record of something past its last day: that the day can't end, or why it may. */
export function HoldsTheDay({
  subject,
  name,
  left: read,
  carries,
  contextOrganisationId,
}: {
  subject: CarriedSubject;
  name: string;
  /** What was left open today. */
  left: Loaded<Carried[]>;
  carries: boolean;
  contextOrganisationId: string;
}) {
  if (!read.ok) {
    return (
      <SectionCard
        title="Whether it holds the day open"
        description="This couldn’t be read, so nothing can be left for tomorrow from here."
      >
        <ErrorState problem={read.problem} />
      </SectionCard>
    );
  }
  const left = carriedFor(read.value, subject);
  if (left) {
    return (
      <SectionCard
        title="Left for tomorrow"
        description="Today may end without it. Tomorrow it is asked again."
      >
        <DescriptionList items={[{ label: 'Why', value: left.reason ?? 'Not recorded' }]} />
      </SectionCard>
    );
  }
  return (
    <SectionCard
      title="It holds the day open"
      description="Its last day has passed, so today can’t end until it is settled or somebody gives the reason why not."
    >
      {carries && (
        <Box sx={{ px: 4, py: 3 }}>
          <LeaveForTomorrow
            subject={subject}
            name={name}
            contextOrganisationId={contextOrganisationId}
          />
        </Box>
      )}
    </SectionCard>
  );
}
