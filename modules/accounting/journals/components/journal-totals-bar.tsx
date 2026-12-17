'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { formatAmount } from '@/lib/accounting/money';
import { journalTotals } from '../journal-balance';

/** The fields of a line the totals read (a subset of the form's line values). */
export interface TotalsLine {
  side: string;
  amount: string;
  currencyCode: string;
  /** '' for none, as the form holds it. */
  functionalAmount: string;
}

const DECIMAL = /^\d+(\.\d+)?$/;

interface JournalTotalsBarProps {
  lines: readonly TotalsLine[];
  /** `null` when the organisation's functional currency is unknown: totals show as plain decimals. */
  functionalCurrency: string | null;
}

/**
 * The lines' totals in the functional currency (R10), with the balance sentence. The money helpers
 * throw on anything but a decimal, so a line with a half-typed amount shows no totals yet.
 */
export function JournalTotalsBar({ lines, functionalCurrency }: JournalTotalsBarProps) {
  const complete = lines.every(
    (line) =>
      DECIMAL.test(line.amount) &&
      (line.functionalAmount === '' || DECIMAL.test(line.functionalAmount)),
  );
  const totals = complete
    ? journalTotals(
        lines.map((line) => ({
          side: line.side,
          amount: line.amount,
          currencyCode: line.currencyCode,
          functionalAmount: line.functionalAmount === '' ? null : line.functionalAmount,
        })),
        functionalCurrency,
      )
    : null;

  const show = (value: string | null | undefined): string => {
    if (value === null || value === undefined) return '—';
    return functionalCurrency === null ? value : formatAmount(value, functionalCurrency);
  };

  let sentence: string | null = null;
  if (!complete) sentence = 'Enter every amount to see the totals.';
  else if (totals?.balanced === null) {
    sentence = 'The balance is checked when every foreign-currency line has its rate.';
  } else if (totals?.balanced === true) sentence = 'Debits and credits are equal.';

  const cells = [
    ['Debit total', show(totals?.debit)],
    ['Credit total', show(totals?.credit)],
    ['Difference', show(totals?.difference)],
  ] as const;

  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{ display: 'grid', gap: 2, p: 4, border: 1, borderColor: 'divider', borderRadius: 2 }}
    >
      <Box
        component="dl"
        sx={{
          m: 0,
          display: 'grid',
          gap: 3,
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
        }}
      >
        {cells.map(([label, value]) => (
          <Box key={label} sx={{ display: 'grid', gap: 0.5 }}>
            <Typography component="dt" variant="caption" sx={{ color: 'text.secondary' }}>
              {label}
            </Typography>
            <Typography
              component="dd"
              sx={{ m: 0, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
            >
              {value}
            </Typography>
          </Box>
        ))}
      </Box>
      {sentence !== null && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {sentence}
        </Typography>
      )}
    </Box>
  );
}
