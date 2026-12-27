import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { shortId } from '@/lib/format';
import type { Till, TillSession } from '../till-contract';
import { formatCash, isLive, KIND_LABELS, tillPath, tillState } from '../till-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** Who holds a till now. */
export function heldBy(
  session: TillSession | null | undefined,
  people: ReadonlyMap<string, string>,
): string {
  if (session === undefined) return '—';
  if (!isLive(session)) return 'Nobody';
  return people.get(session.tellerId) ?? shortId(session.tellerId);
}

/** The tills and vaults by code, the platform's one order. */
export function TillTable({
  tills,
  sessions,
  people,
  branchLabel,
}: {
  tills: readonly Till[];
  /** The newest day of each till. */
  sessions: ReadonlyMap<string, TillSession | null | undefined>;
  people: ReadonlyMap<string, string>;
  branchLabel: (branchId: string) => string;
}) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Tills and vaults table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Tills and vaults" sx={{ minWidth: 900 }}>
        <TableHead>
          <TableRow>
            <TableCell>Till</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>Held by</TableCell>
            <TableCell sx={NUMERIC}>Cash</TableCell>
            <TableCell sx={NUMERIC}>Limit</TableCell>
            <TableCell>Now</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tills.map((till) => {
            const session = sessions.get(till.id);
            const state = tillState(till, session);
            return (
              <TableRow key={till.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={tillPath(till.id)}
                    variant="body2"
                    noWrap
                    title={till.name}
                    sx={{ display: 'block', maxWidth: 280, fontWeight: 700 }}
                  >
                    {till.name}
                    <LinkPendingIndicator />
                  </Link>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {KIND_LABELS[till.kind]} · {till.code}
                  </Typography>
                </TableCell>
                <TableCell>{branchLabel(till.branchId)}</TableCell>
                <TableCell>{heldBy(session, people)}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatCash(till.cashBalance, till.currencyCode)}
                  {till.overLimit && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      Over its limit
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {till.cashLimit === null
                    ? 'No limit'
                    : formatCash(till.cashLimit, till.currencyCode)}
                </TableCell>
                <TableCell>
                  <StatusChip value={till.status} label={state.label} tone={state.tone} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
