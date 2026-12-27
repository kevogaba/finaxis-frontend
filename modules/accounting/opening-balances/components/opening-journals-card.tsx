import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import { JournalsOfPosting } from '../../posted-journals/components/journals-of-posting';
import type { JournalOfPosting } from '../../posted-journals/posted-contract';

interface OpeningJournalsCardProps {
  openingDate: string;
  journals: readonly JournalOfPosting[];
  reversed: boolean;
  branchNames: ReadonlyMap<string, string>;
}

/** The journals this batch's approval posted, one for each branch. */
export function OpeningJournalsCard({
  openingDate,
  journals,
  reversed,
  branchNames,
}: OpeningJournalsCardProps) {
  const iso = fromWireDate(openingDate);
  return (
    <SectionCard
      title="Posted journals"
      description="One journal per branch, dated the opening date."
    >
      <Box sx={{ p: 4, display: 'grid', gap: 3 }}>
        <JournalsOfPosting label="Opening journals" journals={journals} branchNames={branchNames} />
        {reversed && (
          <Typography variant="body2">Open a journal to see the one that reversed it.</Typography>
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
