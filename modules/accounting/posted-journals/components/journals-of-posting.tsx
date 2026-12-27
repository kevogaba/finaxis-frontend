import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { shortId } from '@/lib/format';
import type { JournalOfPosting } from '../posted-contract';

interface JournalsOfPostingProps {
  label: string;
  journals: readonly JournalOfPosting[];
  /** Branch names by id; a missing one shows a short id. */
  branchNames: ReadonlyMap<string, string>;
  /** The journal whose page this is, named without a link. */
  current?: string;
}

/** The journals one posting wrote, the primary first, each with its branch. */
export function JournalsOfPosting({
  label,
  journals,
  branchNames,
  current,
}: JournalsOfPostingProps) {
  const branch = (id: string | null) =>
    id === null ? 'Head office' : (branchNames.get(id) ?? `Branch ${shortId(id)}`);
  return (
    <Box
      component="ul"
      aria-label={label}
      sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1 }}
    >
      {journals.map((journal) => (
        <Typography key={journal.id} component="li" variant="body2">
          {journal.id === current ? (
            `Journal ${journal.entryNumber} (this one)`
          ) : (
            <Link component={NextLink} href={`/accounting/journals/${journal.id}`}>
              {`Journal ${journal.entryNumber}`}
            </Link>
          )}
          {` · ${branch(journal.branchId)}`}
        </Typography>
      ))}
    </Box>
  );
}
