import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { shortId } from '@/lib/format';
import { labelFor, NORMAL_BALANCES } from '../../reference-data';
import { roleLabel } from '../../mapping-sets/account-roles';
import type { RuleLeg } from '../posting-rule-contract';

interface NamedAccount {
  code: string;
  name: string;
  currencyCode: string;
}

/** What the leg posts, in words. */
function amountText(leg: RuleLeg): string {
  if (leg.isRounding) return 'The currency rounding difference, when there is one';
  const source = leg.amountSource ?? '—';
  if (leg.isResidual) return `What is left of ${source}`;
  return leg.percentage === '100' ? `All of ${source}` : `${leg.percentage}% of ${source}`;
}

interface LegsTableProps {
  legs: readonly RuleLeg[];
  /** The accounts that could be read, by id; another shows its short id. */
  accounts: ReadonlyMap<string, NamedAccount>;
  linkAccounts: boolean;
}

/** A version's legs, in order. */
export function LegsTable({ legs, accounts, linkAccounts }: LegsTableProps) {
  const target = (leg: RuleLeg) => {
    if (leg.accountRole !== null) {
      return (
        <>
          {roleLabel(leg.accountRole)}
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Role, from the mapping set
          </Typography>
        </>
      );
    }
    if (leg.accountId === null) return '—';
    const account = accounts.get(leg.accountId);
    const label = account
      ? `${account.code} · ${account.name} (${account.currencyCode})`
      : `Account ${shortId(leg.accountId)}`;
    return linkAccounts ? (
      <Link component={NextLink} href={`/accounting/accounts/${leg.accountId}`} variant="body2">
        {label}
      </Link>
    ) : (
      label
    );
  };
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Legs table">
      <Table aria-label="Legs" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Leg</TableCell>
            <TableCell>Side</TableCell>
            <TableCell>Posts to</TableCell>
            <TableCell>Amount</TableCell>
            <TableCell>Narrative</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {legs.map((leg) => (
            <TableRow key={leg.number}>
              <TableCell>{leg.number}</TableCell>
              <TableCell>
                {leg.side === null ? 'Either' : labelFor(NORMAL_BALANCES, leg.side)}
              </TableCell>
              <TableCell>{target(leg)}</TableCell>
              <TableCell>
                <Box sx={{ overflowWrap: 'anywhere' }}>{amountText(leg)}</Box>
                {leg.settlesAtCarrying && (
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Settles at the value in the books
                  </Typography>
                )}
              </TableCell>
              <TableCell>{leg.narrative ?? '—'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
