import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { formatAmount } from '@/lib/accounting/money';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { PostedJournalSummary } from '../posted-contract';
import { JournalTypeChip } from './journal-type-chip';

const NARRATIVE_MAX_WIDTH = 280;

/** The branch a journal names: its name, a short id when the name is unknown, else All branches. */
function branchLabel(branchId: string | null, names: ReadonlyMap<string, string>): string {
  if (branchId === null) return 'All branches';
  return names.get(branchId) ?? `Branch ${shortId(branchId)}`;
}

interface PostedJournalsTableProps {
  journals: readonly PostedJournalSummary[];
  /** Branch names by id (`resolveBranchNames`); an id not in it shows a short id. */
  branchNames: ReadonlyMap<string, string>;
}

/**
 * The posted journals on one page, newest first. Server Component: the entry number links to the
 * record and nothing here needs the browser. The region scrolls sideways at 375 px.
 */
export function PostedJournalsTable({ journals, branchNames }: PostedJournalsTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Posted journals table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Posted journals" sx={{ minWidth: 960 }}>
        <TableHead>
          <TableRow>
            <TableCell>Entry</TableCell>
            <TableCell>Posting date</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Narrative</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell align="right">Total</TableCell>
            <TableCell align="right">Lines</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {journals.map((journal) => (
            <TableRow key={journal.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/journals/${journal.id}`}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {journal.entryNumber}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {formatBusinessDate(journal.postingDate, 'short')}
                </Typography>
              </TableCell>
              <TableCell>
                <JournalTypeChip type={journal.entryType} />
              </TableCell>
              <TableCell>
                {journal.narrative === null ? (
                  '—'
                ) : (
                  <TruncatedText value={journal.narrative} maxWidth={NARRATIVE_MAX_WIDTH} />
                )}
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {branchLabel(journal.branchId, branchNames)}
                </Typography>
              </TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatAmount(journal.totalFunctionalAmount, journal.functionalCurrencyCode)}
              </TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {journal.lineCount}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
