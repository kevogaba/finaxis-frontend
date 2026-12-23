import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import type { PostingRule } from '../posting-rule-contract';

/** One page of rules, by code. The region scrolls sideways at 375 px. */
export function PostingRulesTable({ rules }: { rules: readonly PostingRule[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Posting rules table">
      <Table aria-label="Posting rules" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Code</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Event</TableCell>
            <TableCell>Product class</TableCell>
            <TableCell>Currency</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rules.map((rule) => (
            <TableRow key={rule.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/posting-rules/${rule.id}`}
                  variant="body2"
                  noWrap
                  title={rule.code}
                  sx={{ display: 'block', maxWidth: 220, fontFamily: 'monospace', fontWeight: 700 }}
                >
                  {rule.code}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <TruncatedText value={rule.name} maxWidth={260} />
              </TableCell>
              <TableCell>
                <TruncatedText value={rule.eventCode} maxWidth={220} />
              </TableCell>
              <TableCell>
                <TruncatedText value={rule.productClass ?? 'Any'} maxWidth={180} />
              </TableCell>
              <TableCell>{rule.currencyCode ?? 'Any'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
