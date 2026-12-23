import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { formatSignedAmount } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import type { AccountBalance } from '../report-contract';

const FAILURE_SENTENCES = {
  noBusinessDate: "The balance can't be read until the organisation's business date is set.",
  unavailable: "The balance can't be read right now.",
} as const;

interface AccountBalanceCardProps {
  /** The balance as of the business date, or `null` when it could not be read. */
  balance: AccountBalance | null;
  failure: keyof typeof FAILURE_SENTENCES | null;
  /** The scope the balance is read for: "All branches", or the branch's name. */
  branchLabel: string;
  /** For a watched account read across all branches: how it compares with its threshold. */
  watch?: { over: boolean; text: string } | null;
  /** The ledger for this account, carrying the branch when the balance is branch-scoped. */
  ledgerHref: string;
}

/**
 * An account's balance on its chart record (R17): the functional balance as of the business date,
 * the own-currency balance beside it for a foreign account, and a link to the account's ledger. A
 * failed read stays inside the card, so the record still renders.
 */
export function AccountBalanceCard({
  balance,
  failure,
  branchLabel,
  watch = null,
  ledgerHref,
}: AccountBalanceCardProps) {
  return (
    <SectionCard title="Balance">
      {balance === null ? (
        <Box sx={{ display: 'grid', gap: 2, px: 4, py: 3 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {FAILURE_SENTENCES[failure ?? 'unavailable']}
          </Typography>
        </Box>
      ) : (
        <>
          <Typography variant="body2" sx={{ color: 'text.secondary', px: 4, pt: 3 }}>
            {`As of ${formatBusinessDate(balance.asOfDate, 'long')} (today's business date)`}
          </Typography>
          <DescriptionList columns={1} items={balanceItems(balance, branchLabel)} />
          {watch !== null && (
            <Alert severity={watch.over ? 'warning' : 'info'} role="note" sx={{ mx: 4, mb: 3 }}>
              {watch.text}
            </Alert>
          )}
        </>
      )}
      <Box sx={{ px: 4, pb: 3 }}>
        <Link component={NextLink} href={ledgerHref} underline="hover">
          Open ledger
        </Link>
      </Box>
    </SectionCard>
  );
}

function balanceItems(balance: AccountBalance, branchLabel: string): DescriptionItem[] {
  const functional = balance.functionalCurrencyCode;
  const own = balance.accountCurrencyCode;
  const items: DescriptionItem[] = [
    { label: 'Branch', value: branchLabel },
    { label: 'Balance', value: formatSignedAmount(balance.balanceSigned, functional) },
  ];
  if (own !== functional) {
    items.push({
      label: `Balance in ${own}`,
      value: formatSignedAmount(balance.accountCurrencyBalanceSigned, own),
    });
  }
  return items;
}
