import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { resolveUserNames } from '@/lib/api/lookups';
import { RATES_PATH } from '../rate-rules';
import { listExchangeRates } from '../rate-service';
import { ExchangeRatesTable } from './exchange-rates-table';

const PREVIEW_SIZE = 5;

/**
 * The approvals page's exchange rates: the five newest waiting for approval and a link to the whole
 * filtered list. A bounded preview, since the page's one URL cursor belongs to its journals. A plain
 * async function, called like the page's own journals section.
 */
export async function pendingRatesSection({
  callerId,
  timeZone,
}: {
  callerId: string;
  timeZone: string;
}) {
  const result = await load(
    listExchangeRates({
      currency: null,
      type: null,
      status: 'PENDING',
      from: null,
      to: null,
      page: 0,
      size: PREVIEW_SIZE,
    }),
  );
  if (!result.ok) {
    return (
      <SectionCard title="Exchange rates waiting for approval">
        <ErrorState problem={result.problem} />
      </SectionCard>
    );
  }
  const { items, page } = result.value;
  const names = await resolveUserNames(items.map((rate) => rate.proposedBy));
  return (
    <SectionCard
      title="Exchange rates waiting for approval"
      actions={
        page.totalItems > items.length ? (
          <Button component={NextLink} href={`${RATES_PATH}?status=PENDING`} size="small">
            View all {page.totalItems} rates
          </Button>
        ) : undefined
      }
    >
      {items.length > 0 ? (
        <ExchangeRatesTable
          rates={items}
          names={names}
          callerId={callerId}
          timeZone={timeZone}
          caption="Exchange rates waiting for approval"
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
