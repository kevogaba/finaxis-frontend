import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { resolveUserNames } from '@/lib/api/lookups';
import { TOLERANCES_PATH } from '../tolerance-rules';
import { listTolerances } from '../tolerance-service';
import { TolerancesTable } from './tolerances-table';

const PREVIEW_SIZE = 5;
const TITLE = 'Exchange rate tolerances waiting for approval';

/** The approvals page's tolerances: the five newest pending and a link to the rest, like the rates. */
export async function pendingTolerancesSection({
  callerId,
  timeZone,
}: {
  callerId: string;
  timeZone: string;
}) {
  const result = await load(listTolerances({ status: 'PENDING', page: 0, size: PREVIEW_SIZE }));
  if (!result.ok) {
    return (
      <SectionCard title={TITLE}>
        <ErrorState problem={result.problem} />
      </SectionCard>
    );
  }
  const { items, page } = result.value;
  const names = await resolveUserNames(items.map((tolerance) => tolerance.proposedBy));
  return (
    <SectionCard
      title={TITLE}
      actions={
        page.totalItems > items.length ? (
          <Button component={NextLink} href={`${TOLERANCES_PATH}?status=PENDING`} size="small">
            View all {page.totalItems} tolerances
          </Button>
        ) : undefined
      }
    >
      {items.length > 0 ? (
        <TolerancesTable
          tolerances={items}
          names={names}
          callerId={callerId}
          timeZone={timeZone}
          caption={TITLE}
        />
      ) : (
        <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Nothing is waiting for approval.
          </Typography>
        </Box>
      )}
    </SectionCard>
  );
}
