import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { resolveUserNames } from '@/lib/api/lookups';
import { listAdoptions, listOfferedTemplates } from '../template-service';
import { AdoptionsTable } from './adoptions-table';

const TITLE = 'Chart template waiting for approval';

/** The approvals page's chart template request. An institution has at most one waiting. */
export async function pendingAdoptionSection({
  callerId,
  timeZone,
}: {
  callerId: string;
  timeZone: string;
}) {
  const [requests, templates] = await Promise.all([
    load(listAdoptions({ page: 0, size: 10, status: 'PENDING_APPROVAL' })),
    load(listOfferedTemplates()),
  ]);
  if (!requests.ok) {
    return (
      <SectionCard title={TITLE}>
        <ErrorState problem={requests.problem} />
      </SectionCard>
    );
  }
  const { items } = requests.value;
  const names = await resolveUserNames(items.map((adoption) => adoption.createdBy));
  return (
    <SectionCard title={TITLE}>
      {items.length > 0 ? (
        <AdoptionsTable
          adoptions={items}
          templates={templates.ok ? templates.value.items : []}
          names={names}
          callerId={callerId}
          timeZone={timeZone}
          caption={TITLE}
        />
      ) : (
        <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            No chart template is waiting.
          </Typography>
        </Box>
      )}
    </SectionCard>
  );
}
