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
import { formatInstant } from '@/lib/format';
import { waitedFor } from '@/lib/waited-for';

/** One request that waits, in words. */
export interface ApprovalRow {
  key: string;
  /** What is asked, which opens the page it is decided on where there is one. */
  kind: string;
  href: string | null;
  /** The institution's own name for it, whose it is, and where, whichever there are. */
  about: readonly string[];
  amount: string;
  askedBy: string;
  requestedAt: string;
}

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What waits for a decision in a module, each row opening the page it is decided on. */
export function ApprovalTable({
  label,
  rows,
  timeZone,
  now,
}: {
  /** Names the scrolling region, as in `Payment approvals table`. */
  label: string;
  rows: readonly ApprovalRow[];
  timeZone: string;
  now: Date;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={label}>
      <Table aria-label="Waiting for a decision" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>What</TableCell>
            <TableCell>About</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Waiting</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ key, kind, href, about, amount, askedBy, requestedAt }) => {
            const { date, time } = formatInstant(requestedAt, timeZone);
            const [first, ...rest] = about;
            return (
              <TableRow key={key}>
                <TableCell component="th" scope="row">
                  {href === null ? (
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {kind}
                    </Typography>
                  ) : (
                    <Link component={NextLink} href={href} variant="body2" sx={{ fontWeight: 700 }}>
                      {kind}
                      <LinkPendingIndicator />
                    </Link>
                  )}
                </TableCell>
                <TableCell sx={{ overflowWrap: 'anywhere', minWidth: 220 }}>
                  {first}
                  {rest.length > 0 && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {rest.join(' · ')}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>{amount}</TableCell>
                <TableCell>{askedBy}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {waitedFor(requestedAt, now)}
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {date} · {time}
                  </Typography>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
