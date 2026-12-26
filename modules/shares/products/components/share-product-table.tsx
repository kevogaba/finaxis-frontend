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
import type { ShareProduct, ShareTerms } from '../share-product-contract';
import { formatShareAmount, productPath, SHARE_CLASS_LABELS } from '../share-product-rules';

interface ShareProductTableProps {
  products: readonly ShareProduct[];
  /** Each product's newest version: `null` without one, missing when it couldn't be read. */
  terms: ReadonlyMap<string, ShareTerms | null>;
}

/** The products by code, each with its newest terms and whether they still wait. */
export function ShareProductTable({ products, terms }: ShareProductTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Share products table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Share products" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Code</TableCell>
            <TableCell>Type</TableCell>
            <TableCell align="right">Price of one share</TableCell>
            <TableCell align="right">Least a member holds</TableCell>
            <TableCell>Newest terms</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {products.map((product) => {
            const newest = terms.get(product.id);
            const amount = (value: string | undefined) =>
              value === undefined ? '—' : formatShareAmount(value, product.currencyCode);
            return (
              <TableRow key={product.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={productPath(product.id)}
                    variant="body2"
                    noWrap
                    title={product.name}
                    sx={{ display: 'block', maxWidth: 320, fontWeight: 700 }}
                  >
                    {product.name}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace' }}>{product.code}</TableCell>
                <TableCell>{SHARE_CLASS_LABELS[product.shareClass]}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  {amount(newest?.parValue)}
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  {amount(newest?.minimumPaid)}
                </TableCell>
                <TableCell sx={newest ? undefined : { color: 'text.secondary' }}>
                  {newest ? (
                    <StatusChip value={newest.status} />
                  ) : newest === null ? (
                    'None yet'
                  ) : (
                    "Can't be read"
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
