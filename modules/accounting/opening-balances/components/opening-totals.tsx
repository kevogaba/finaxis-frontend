import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import {
  absoluteAmount,
  compareAmounts,
  formatAmount,
  subtractAmounts,
} from '@/lib/accounting/money';

interface OpeningTotalsProps {
  debit: string;
  credit: string;
  currency: string;
  lineCount: number;
  /** Lines the totals leave out, in the editor. */
  incomplete?: number;
  /** Announce changes (the editor); a record's totals don't change. */
  live?: boolean;
}

/** The sentence under the totals: whether the sides are equal, and what the totals leave out. */
function balanceSentence(
  { debit, credit, lineCount, incomplete = 0 }: OpeningTotalsProps,
  difference: string,
): string {
  if (lineCount === 0) return 'There are no lines yet.';
  const order = compareAmounts(debit, credit);
  const balance =
    order === 0
      ? 'Debits and credits are equal.'
      : `${order === 1 ? 'Debits' : 'Credits'} are higher by ${difference}.`;
  if (incomplete === 0) return balance;
  const left =
    incomplete === 1
      ? '1 line without a complete amount is left out.'
      : `${String(incomplete)} lines without a complete amount are left out.`;
  return `${balance} ${left}`;
}

/** Debits, credits and their difference in the functional currency, summed exactly. */
export function OpeningTotals(props: OpeningTotalsProps) {
  const { debit, credit, currency, lineCount, live = false } = props;
  const difference = formatAmount(absoluteAmount(subtractAmounts(debit, credit)), currency);
  const cells = [
    ['Lines', String(lineCount)],
    ['Total debits', formatAmount(debit, currency)],
    ['Total credits', formatAmount(credit, currency)],
    ['Difference', difference],
  ] as const;
  return (
    <Box
      {...(live ? { role: 'status', 'aria-live': 'polite', 'aria-label': 'Totals' } : {})}
      sx={{ display: 'grid', gap: 2, p: 4, border: 1, borderColor: 'divider', borderRadius: 2 }}
    >
      <Box
        component="dl"
        sx={{
          m: 0,
          display: 'grid',
          gap: 3,
          gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, minmax(0, 1fr))' },
        }}
      >
        {cells.map(([label, value]) => (
          <Box key={label} sx={{ display: 'grid', gap: 0.5, minWidth: 0 }}>
            <Typography component="dt" variant="caption" sx={{ color: 'text.secondary' }}>
              {label}
            </Typography>
            <Typography
              component="dd"
              sx={{
                m: 0,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                overflowWrap: 'anywhere',
              }}
            >
              {value}
            </Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {balanceSentence(props, difference)}
      </Typography>
    </Box>
  );
}
