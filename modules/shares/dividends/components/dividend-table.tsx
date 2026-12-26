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
import { formatShareAmount } from '../../products/share-product-rules';
import type { Dividend } from '../dividend-contract';
import {
  dividendPath,
  dividendTitle,
  DIVIDEND_STATUS_LABELS,
  DIVIDEND_STATUS_TONES,
} from '../dividend-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** One page of dividends. Server Component. */
export function DividendTable({
  dividends,
  person,
}: {
  dividends: readonly Dividend[];
  person: (id: string) => string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Dividends table">
      <Table aria-label="Dividends" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Surplus</TableCell>
            <TableCell sx={NUMERIC}>Set aside</TableCell>
            <TableCell sx={NUMERIC}>Dividend</TableCell>
            <TableCell>Prepared by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {dividends.map((dividend) => {
            const { id, source, totalDeclared, status, computing } = dividend;
            const money = (amount: string | null | undefined) =>
              source === null || amount === null || amount === undefined
                ? '—'
                : formatShareAmount(amount, source.currencyCode);
            return (
              <TableRow key={id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={dividendPath(id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {dividendTitle(dividend)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell sx={NUMERIC}>{money(source?.amount)}</TableCell>
                <TableCell sx={NUMERIC}>
                  {computing ? 'Being worked out' : money(totalDeclared)}
                </TableCell>
                <TableCell>{person(dividend.createdBy)}</TableCell>
                <TableCell>
                  <StatusChip
                    value={status}
                    label={DIVIDEND_STATUS_LABELS[status]}
                    tone={DIVIDEND_STATUS_TONES[status]}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
