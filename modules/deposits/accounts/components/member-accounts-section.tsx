import type { ReactNode } from 'react';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { isPositiveAmount } from '@/lib/accounting/money';
import { familyInfo, type DepositFamily } from '../../families';
import { formatMoney } from '../../products/deposit-product-rules';
import type { StatedAccount } from '../deposit-account-contract';
import { SCOPED_ACCOUNTS_NOTE, totalHeld } from '../deposit-account-rules';
import { AccountLink, NUMERIC } from './deposit-account-table';

const DESCRIPTIONS: Record<DepositFamily, string> = {
  savings: 'Money the member can take out.',
  bosa: 'Paid back only when the member leaves.',
};

interface MemberAccountsSectionProps {
  family: DepositFamily;
  accounts: readonly StatedAccount[];
  totalItems: number;
  /** Whether the reader sees some branches only. */
  scoped: boolean;
  branchLabel: (branchId: string) => string;
  actions?: ReactNode;
}

/** What one member holds in one family. Server Component. */
export function MemberAccountsSection({
  family,
  accounts,
  totalItems,
  scoped,
  branchLabel,
  actions,
}: MemberAccountsSectionProps) {
  const total = totalHeld(accounts, !scoped && accounts.length === totalItems);
  const earns = family === 'savings';
  const { title } = familyInfo(family);
  return (
    <SectionCard
      title={title}
      actions={actions}
      description={
        scoped ? `${DESCRIPTIONS[family]} ${SCOPED_ACCOUNTS_NOTE}` : DESCRIPTIONS[family]
      }
    >
      {accounts.length === 0 ? (
        <EmptyState
          title={totalItems === 0 ? 'No accounts' : 'No more accounts'}
          description={
            earns
              ? 'This member has no savings account.'
              : 'An account opens with the first money the member pays into it.'
          }
        />
      ) : (
        <TableContainer tabIndex={0} role="region" aria-label={`${title} table`}>
          <Table aria-label={title} sx={{ minWidth: 760 }}>
            <TableHead>
              <TableRow>
                <TableCell>Account</TableCell>
                <TableCell>Product</TableCell>
                <TableCell>Branch</TableCell>
                {earns && <TableCell sx={NUMERIC}>Interest not yet added</TableCell>}
                <TableCell sx={NUMERIC}>On hold</TableCell>
                <TableCell sx={NUMERIC}>Balance</TableCell>
                <TableCell>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {accounts.map((account) => {
                const money = (amount: string) => formatMoney(amount, account.currencyCode);
                return (
                  <TableRow key={account.id}>
                    <TableCell component="th" scope="row">
                      <AccountLink family={family} {...account} />
                    </TableCell>
                    <TableCell>{account.productName}</TableCell>
                    <TableCell>{branchLabel(account.branchId)}</TableCell>
                    {earns && <TableCell sx={NUMERIC}>{money(account.accruedInterest)}</TableCell>}
                    <TableCell sx={NUMERIC}>
                      {isPositiveAmount(account.heldAmount) ? money(account.heldAmount) : '—'}
                    </TableCell>
                    <TableCell sx={NUMERIC}>{money(account.balance)}</TableCell>
                    <TableCell>
                      <StatusChip value={account.status} />
                    </TableCell>
                  </TableRow>
                );
              })}
              {total !== null && accounts.length > 1 && (
                <TableRow>
                  <TableCell
                    component="th"
                    scope="row"
                    colSpan={earns ? 5 : 4}
                    sx={{ fontWeight: 700 }}
                  >
                    Together
                  </TableCell>
                  <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>{total}</TableCell>
                  <TableCell />
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </SectionCard>
  );
}
