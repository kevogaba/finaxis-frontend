import Box from '@mui/material/Box';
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
import { formatBusinessDate } from '@/lib/format';
import type { DepositFamily } from '../../families';
import type { DepositProduct } from '../deposit-product-contract';
import {
  formatMoney,
  productPath,
  ratesSummary,
  TYPE_LABELS,
  type CurrentRules,
} from '../deposit-product-rules';
import { ProductStatus } from '@/components/data-display/product-status';

interface DepositProductTableProps {
  family: DepositFamily;
  products: readonly DepositProduct[];
  /** Each product's rules; missing when they couldn't be read. */
  rules: ReadonlyMap<string, CurrentRules>;
}

/** A family's products by code, each with what applies now and whether a change waits. */
export function DepositProductTable({ family, products, rules }: DepositProductTableProps) {
  const savings = family === 'savings';
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Products table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Products" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Product</TableCell>
            {savings && <TableCell>Kind</TableCell>}
            <TableCell>Interest a year</TableCell>
            {!savings && <TableCell align="right">Lowest balance that earns</TableCell>}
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
                    href={productPath(family, product.id)}
                    variant="body2"
                    noWrap
                    title={product.name}
                    sx={{ display: 'block', maxWidth: 320, fontWeight: 700 }}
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
                {savings && <TableCell>{TYPE_LABELS[product.type]}</TableCell>}
                <TableCell>{inForce ? ratesSummary(inForce, product.type) : nothing}</TableCell>
                {!savings && (
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {inForce
                      ? formatMoney(inForce.minimumInterestBalance, inForce.currencyCode)
                      : nothing}
                  </TableCell>
                )}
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
