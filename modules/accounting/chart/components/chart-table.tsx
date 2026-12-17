import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import {
  ACCOUNT_CLASSES,
  ACCOUNT_USAGES,
  CONTROL_SUBLEDGER_KINDS,
  GL_ACCOUNT_STATUSES,
  labelFor,
  statusTone,
} from '../../reference-data';
import type { GlAccount } from '../chart-contract';

const CODE_MAX_WIDTH = 160;
const NAME_MAX_WIDTH = 280;

/** The control column: the sub-ledger kind a control account reconciles to, else No. */
function controlLabel(account: GlAccount): string {
  if (!account.isControlAccount) return 'No';
  return account.controlSubledgerKind
    ? `Yes: ${labelFor(CONTROL_SUBLEDGER_KINDS, account.controlSubledgerKind)}`
    : 'Yes';
}

interface ChartTableProps {
  accounts: readonly GlAccount[];
}

/**
 * The chart of accounts, one page at a time, in code order. Server Component: the code links to
 * the record and nothing here needs the browser. The region scrolls sideways at 375 px, so a long
 * code or name never widens the page.
 */
export function ChartTable({ accounts }: ChartTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Chart of accounts table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Chart of accounts" sx={{ minWidth: 880 }}>
        <TableHead>
          <TableRow>
            <TableCell>Code</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Class</TableCell>
            <TableCell>Usage</TableCell>
            <TableCell>Control</TableCell>
            <TableCell>Currency</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {accounts.map((account) => (
            <TableRow key={account.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/accounts/${account.id}`}
                  variant="body2"
                  sx={{
                    display: 'block',
                    maxWidth: CODE_MAX_WIDTH,
                    // A long code wraps at any character inside the column; it is never cut off.
                    overflowWrap: 'anywhere',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                  }}
                >
                  {account.code}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <TruncatedText value={account.name} maxWidth={NAME_MAX_WIDTH} />
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {labelFor(ACCOUNT_CLASSES, account.accountClass)}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {labelFor(ACCOUNT_USAGES, account.usage)}
                </Typography>
              </TableCell>
              <TableCell>
                <TruncatedText value={controlLabel(account)} maxWidth={220} />
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span" sx={{ fontFamily: 'monospace' }}>
                  {account.currencyCode}
                </Typography>
              </TableCell>
              <TableCell>
                <StatusChip
                  value={account.status}
                  label={labelFor(GL_ACCOUNT_STATUSES, account.status)}
                  tone={statusTone(account.status)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
