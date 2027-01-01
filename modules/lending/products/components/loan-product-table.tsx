import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { ProductStatus } from '@/components/data-display/product-status';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import type { LoanProduct } from '../loan-product-contract';
import {
  amountSummary,
  mostInstalments,
  percent,
  productPath,
  waitsForSecurity,
  type CurrentRules,
} from '../loan-product-rules';

interface LoanProductTableProps {
  products: readonly LoanProduct[];
  /** Each product's rules; missing when they couldn't be read. */
  rules: ReadonlyMap<string, CurrentRules>;
}

/** The loan products by code, each with what applies now and whether a change waits. */
export function LoanProductTable({ products, rules }: LoanProductTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Products table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Products" sx={{ minWidth: 980 }}>
        <TableHead>
          <TableRow>
            <TableCell>Product</TableCell>
            <TableCell>Amount</TableCell>
            <TableCell align="right">Interest a year</TableCell>
            <TableCell>Most instalments</TableCell>
            <TableCell>Rules in force</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {products.map((product) => {
            const current = rules.get(product.id);
            const inForce = current?.inForce;
            const nothing = current === undefined ? "Can't be read" : '—';
            return (
              <TableRow key={product.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={productPath(product.id)}
                    variant="body2"
                    noWrap
                    title={product.name}
                    sx={{ display: 'block', maxWidth: 280, fontWeight: 700 }}
                  >
                    {product.name}
                    <LinkPendingIndicator />
                  </Link>
                  <Typography
                    variant="body2"
                    sx={{ color: 'text.secondary', fontFamily: 'monospace' }}
                  >
                    {product.code}
                  </Typography>
                </TableCell>
                <TableCell>
                  {inForce ? amountSummary(inForce.rules, inForce.currencyCode) : nothing}
                </TableCell>
                <TableCell align="right">
                  {inForce ? percent(inForce.rules.annualRate) : nothing}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {inForce ? mostInstalments(inForce.rules) : nothing}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {inForce
                    ? `Since ${formatBusinessDate(inForce.effectiveFrom, 'short')}`
                    : current === undefined
                      ? nothing
                      : 'None yet'}
                </TableCell>
                <TableCell>
                  {current && (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
                      <ProductStatus current={current} />
                      {inForce && waitsForSecurity(inForce.rules) && (
                        <StatusChip
                          value="WAITS_FOR_SECURITY"
                          label="Stops at security"
                          tone="warning"
                        />
                      )}
                    </Box>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
