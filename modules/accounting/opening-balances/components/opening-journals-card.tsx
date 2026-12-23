import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { PostedJournalSummary } from '../../posted-journals/posted-contract';
import type { OpeningJournals } from '../opening-journals';

interface OpeningJournalsCardProps {
  openingDate: string;
  /** `null` when they couldn't be read. */
  journals: OpeningJournals | null;
  branchNames: ReadonlyMap<string, string>;
}

/**
 * The journals this batch posted, and those that reversed them. The platform's batch doesn't list
 * them, so the card says when it may not have found them all and links to the day's journals.
 */
export function OpeningJournalsCard({
  openingDate,
  journals,
  branchNames,
}: OpeningJournalsCardProps) {
  const branch = (id: string | null) =>
    id === null ? 'Head office' : (branchNames.get(id) ?? `Branch ${shortId(id)}`);
  const list = (label: string, entries: readonly PostedJournalSummary[]) => (
    <Box component="ul" aria-label={label} sx={{ m: 0, pl: 4, display: 'grid', gap: 1 }}>
      {entries.map((journal) => (
        <Typography key={journal.id} component="li" variant="body2">
          <Link component={NextLink} href={`/accounting/journals/${journal.id}`}>
            {`Journal ${journal.entryNumber}`}
          </Link>
          {` · ${branch(journal.branchId)}`}
        </Typography>
      ))}
    </Box>
  );
  const iso = fromWireDate(openingDate);
  const none = journals === null || journals.posted.length === 0;
  return (
    <SectionCard
      title="Posted journals"
      description="One journal per branch, dated the opening date."
    >
      <Box sx={{ p: 4, display: 'grid', gap: 3 }}>
        {none ? (
          <Typography variant="body2">
            {journals === null
              ? "The journals can't be read right now."
              : "The journals couldn't be found from here."}
          </Typography>
        ) : (
          <>
            {list('Opening journals', journals.posted)}
            {journals.reversals.length > 0 && (
              <>
                <Typography component="h3" variant="subtitle2">
                  Reversed by
                </Typography>
                {list('Reversal journals', journals.reversals)}
              </>
            )}
            {journals.partial && (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                There are many journals on this date, so some may be missing here.
              </Typography>
            )}
          </>
        )}
        <Typography variant="body2">
          <Link component={NextLink} href={`/accounting/journals?from=${iso}&to=${iso}`}>
            {`All journals dated ${formatBusinessDate(openingDate, 'short')}`}
          </Link>
        </Typography>
      </Box>
    </SectionCard>
  );
}
