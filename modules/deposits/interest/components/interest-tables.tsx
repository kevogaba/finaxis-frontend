import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, shortId } from '@/lib/format';
import { NUMERIC } from '../../accounts/components/deposit-account-table';
import { accountPath } from '../../accounts/deposit-account-rules';
import { formatMoney, percent } from '../../products/deposit-product-rules';
import type { Declaration, DeclarationShare } from '../interest-contract';
import { declarationPath, declarationStatus, shareStatus, yearText } from '../interest-rules';

/** One page of what was declared: years, or the rates for people who leave. Server Component. */
export function DeclarationTable({
  declarations,
  leaving,
  productName,
  person,
}: {
  declarations: readonly Declaration[];
  leaving: boolean;
  productName: (declaration: Declaration) => string;
  person: (id: string) => string;
}) {
  const label = leaving ? 'Rates for people who leave' : 'Yearly interest';
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>{leaving ? 'From' : 'Year'}</TableCell>
            <TableCell>Product</TableCell>
            <TableCell sx={NUMERIC}>{leaving ? 'Rate a year' : 'Rate'}</TableCell>
            {leaving ? (
              <TableCell>Approved by</TableCell>
            ) : (
              <TableCell sx={NUMERIC}>Before tax</TableCell>
            )}
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {declarations.map((declaration) => {
            const { id, status, decidedBy, effectiveFrom, totalGross, currencyCode } = declaration;
            const shown = declarationStatus(declaration);
            return (
              <TableRow key={id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={declarationPath(id)}
                    variant="body2"
                    sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                  >
                    {leaving && effectiveFrom !== null
                      ? formatBusinessDate(effectiveFrom, 'short')
                      : yearText(declaration)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>{productName(declaration)}</TableCell>
                <TableCell sx={NUMERIC}>{percent(declaration.ratePercent)}</TableCell>
                {leaving ? (
                  <TableCell>
                    {status === 'APPROVED' && decidedBy !== null ? person(decidedBy) : '—'}
                  </TableCell>
                ) : (
                  <TableCell sx={NUMERIC}>
                    {totalGross === null ? '—' : formatMoney(totalGross, currencyCode)}
                  </TableCell>
                )}
                <TableCell>
                  <StatusChip value={status} label={shown.label} tone={shown.tone} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** One page of what each account gets. Server Component. */
export function ShareTable({
  shares,
  status,
  members,
}: {
  shares: readonly DeclarationShare[];
  status: Declaration['status'];
  members: ReadonlyMap<string, { displayName: string }>;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Interest by member table">
      <Table aria-label="Interest by member" sx={{ minWidth: 980 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Account</TableCell>
            <TableCell sx={NUMERIC}>Earned on</TableCell>
            <TableCell sx={NUMERIC}>Before tax</TableCell>
            <TableCell sx={NUMERIC}>Tax</TableCell>
            <TableCell>Goes to</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {shares.map((share) => {
            const shown = shareStatus(share, status);
            const money = (amount: string | null) =>
              amount === null ? '—' : formatMoney(amount, share.currencyCode);
            return (
              <TableRow key={share.id}>
                <TableCell component="th" scope="row">
                  {members.get(share.memberId)?.displayName ?? `Member ${shortId(share.memberId)}`}
                </TableCell>
                <TableCell>
                  <Link component={NextLink} href={accountPath('bosa', share.accountId)}>
                    {share.accountNumber}
                  </Link>
                </TableCell>
                <TableCell sx={NUMERIC}>{money(share.basisAmount)}</TableCell>
                <TableCell sx={NUMERIC}>{money(share.gross)}</TableCell>
                <TableCell sx={NUMERIC}>{money(share.tax)}</TableCell>
                <TableCell>{shown.route}</TableCell>
                <TableCell>
                  <StatusChip value={shown.label} label={shown.label} tone={shown.tone} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
