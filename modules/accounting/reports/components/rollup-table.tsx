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
import { formatSignedAmount } from '@/lib/accounting/money';
import { ACCOUNT_CLASSES, labelFor } from '@/modules/accounting/reference-data';
import type { RollupNode } from '../report-contract';
import { CAPTION_SR_ONLY } from './caption-sr-only';

/** Two spacing units of indent per level below the first (R12). */
function indentFor(depth: number): number {
  return 2 + 2 * (depth - 1);
}

interface RollupTableProps {
  items: readonly RollupNode[];
  /** The functional currency, or `null` when it is unknown (the figures then carry no symbol). */
  currency: string | null;
  /** The id of the account the roll-up is rooted at, or `null` for the whole chart. */
  rootAccountId?: string | null;
  /** The roll-up rooted at a node (for a node that has sub-accounts). */
  drillHref: (accountId: string) => string;
  /** The ledger of an account (for a node with no sub-accounts). */
  ledgerHref: (accountId: string) => string;
}

/**
 * The account roll-up (R12): the chart as a tree, each node's own movement and its subtree's, in
 * code order with an indent per depth. Server Component.
 */
export function RollupTable({
  items,
  currency,
  rootAccountId = null,
  drillHref,
  ledgerHref,
}: RollupTableProps) {
  const parents = new Set(
    items.flatMap((node) => (node.parentAccountId === null ? [] : [node.parentAccountId])),
  );
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Account roll-up table"
      sx={{ maxHeight: { md: 'calc(100dvh - 340px)' }, minHeight: 240 }}
    >
      <Table stickyHeader sx={{ minWidth: 720 }}>
        <Box component="caption" sx={CAPTION_SR_ONLY}>
          Account roll-up
        </Box>
        <TableHead>
          <TableRow>
            <TableCell component="th" scope="col">
              Account
            </TableCell>
            <TableCell component="th" scope="col">
              Class
            </TableCell>
            <TableCell component="th" scope="col" align="right">
              Own movement
            </TableCell>
            <TableCell component="th" scope="col" align="right">
              With sub-accounts
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((node) => {
            const hasChildren = parents.has(node.accountId);
            return (
              <TableRow key={node.accountId}>
                <TableCell component="th" scope="row" sx={{ pl: indentFor(node.depth) }}>
                  {hasChildren ? (
                    <Typography variant="body2" component="span" sx={{ fontWeight: 700 }}>
                      {node.accountCode}
                    </Typography>
                  ) : (
                    <Link
                      component={NextLink}
                      href={ledgerHref(node.accountId)}
                      variant="body2"
                      sx={{ fontWeight: 700 }}
                    >
                      {node.accountCode}
                      <LinkPendingIndicator />
                    </Link>
                  )}{' '}
                  <Typography variant="body2" component="span">
                    {node.accountName}
                  </Typography>
                  {hasChildren && node.accountId !== rootAccountId && (
                    <Link
                      component={NextLink}
                      href={drillHref(node.accountId)}
                      variant="body2"
                      underline="always"
                      sx={{ ml: 2 }}
                    >
                      Roll up from here
                    </Link>
                  )}
                </TableCell>
                <TableCell>{labelFor(ACCOUNT_CLASSES, node.accountClass)}</TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatSignedAmount(node.ownSigned, currency)}
                </TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatSignedAmount(node.subtreeSigned, currency)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
