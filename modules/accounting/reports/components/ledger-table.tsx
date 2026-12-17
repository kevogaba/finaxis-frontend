import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { EmptyState } from '@/components/data-display/empty-state';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { compareAmounts, formatAmount, formatSignedAmount } from '@/lib/accounting/money';
import { formatBusinessDate, shortId } from '@/lib/format';
import { JournalTypeChip } from '@/modules/accounting/posted-journals/components/journal-type-chip';
import type { LedgerMovement, LedgerPage } from '../report-contract';

const NARRATIVE_MAX_WIDTH = 240;
const AMOUNT_CELL = { fontVariantNumeric: 'tabular-nums' } as const;

/** The branch a movement names: its name, a short id when the name is unknown, else All branches. */
function branchLabel(branchId: string | null, names: ReadonlyMap<string, string>): string {
  if (branchId === null) return 'All branches';
  return names.get(branchId) ?? `Branch ${shortId(branchId)}`;
}

/** A movement column: blank for a zero, else the amount as the platform presents it. */
function amountOrBlank(value: string, currencyCode: string): string {
  return compareAmounts(value, '0') === 0 ? '' : formatAmount(value, currencyCode, 'en-GB', 'code');
}

interface LedgerTableProps {
  page: LedgerPage;
  /** Page 1 opens with "Opening balance"; a later page with "Brought forward". */
  firstPage: boolean;
  /** The account as the table names it: "1000-1.2 Cash on hand", or "account 1a2b3c4d". */
  accountLabel: string;
  /** Branch names by id; an id not in it shows a short id. */
  branchNames: ReadonlyMap<string, string>;
  /** The reader may open journals (`canReadPostedJournals`): entry numbers link to them. */
  linkEntries: boolean;
}

/**
 * One page of an account's ledger (R11), oldest first with a running balance. The opening and the
 * closing rows bracket the movements; a foreign-currency account adds its own-currency columns. A
 * Server Component: nothing here needs the browser.
 */
export function LedgerTable({
  page,
  firstPage,
  accountLabel,
  branchNames,
  linkEntries,
}: LedgerTableProps) {
  const functional = page.functionalCurrencyCode;
  const own = page.accountCurrencyCode;
  const foreign = own !== functional;
  const carried = page.nextCursor !== null;
  const columns = [
    'Date',
    'Entry',
    'Type',
    'Narrative',
    'Branch',
    foreign ? `${functional} debit` : 'Debit',
    foreign ? `${functional} credit` : 'Credit',
    foreign ? `${functional} balance` : 'Balance',
    ...(foreign ? [`${own} debit`, `${own} credit`, `${own} balance`] : []),
  ];
  // The opening and closing rows label five columns and carry the balances in the rest.
  const labelSpan = 5;

  return (
    <>
      <TableContainer
        tabIndex={0}
        role="region"
        aria-label="Ledger table"
        sx={{ maxHeight: { md: 'calc(100dvh - 320px)' } }}
      >
        <Table aria-label={`Ledger of ${accountLabel}`} sx={{ minWidth: foreign ? 1160 : 900 }}>
          <Box
            component="caption"
            sx={{ captionSide: 'top', textAlign: 'left', px: 4, pt: 3, pb: 1.5, fontWeight: 600 }}
          >
            {`Ledger of ${accountLabel}`}
          </Box>
          <TableHead>
            <TableRow>
              {columns.map((name, index) => (
                <TableCell
                  key={name}
                  component="th"
                  scope="col"
                  align={index >= 5 ? 'right' : 'left'}
                >
                  {name}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell component="th" scope="row" colSpan={labelSpan}>
                {firstPage ? 'Opening balance' : 'Brought forward'}
              </TableCell>
              <TableCell align="right" />
              <TableCell align="right" />
              <TableCell align="right" sx={AMOUNT_CELL}>
                {formatSignedAmount(page.openingSigned, functional)}
              </TableCell>
              {foreign && (
                <>
                  <TableCell align="right" />
                  <TableCell align="right" />
                  <TableCell align="right" sx={AMOUNT_CELL}>
                    {formatSignedAmount(page.accountCurrencyOpeningSigned, own)}
                  </TableCell>
                </>
              )}
            </TableRow>
            {page.movements.map((movement) => (
              <MovementRow
                key={movement.lineId}
                movement={movement}
                functional={functional}
                own={own}
                foreign={foreign}
                branchNames={branchNames}
                linkEntries={linkEntries}
              />
            ))}
            <TableRow>
              <TableCell component="th" scope="row" colSpan={labelSpan}>
                {carried ? 'Carried forward' : 'Closing balance'}
              </TableCell>
              <TableCell align="right" />
              <TableCell align="right" />
              <TableCell align="right" sx={AMOUNT_CELL}>
                {formatSignedAmount(page.closingSigned, functional)}
              </TableCell>
              {foreign && (
                <>
                  <TableCell align="right" />
                  <TableCell align="right" />
                  <TableCell align="right" sx={AMOUNT_CELL}>
                    {formatSignedAmount(page.accountCurrencyClosingSigned, own)}
                  </TableCell>
                </>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
      {firstPage && page.movements.length === 0 && (
        <EmptyState title="Nothing was posted to this account in this window." />
      )}
    </>
  );
}

interface MovementRowProps {
  movement: LedgerMovement;
  functional: string;
  own: string;
  foreign: boolean;
  branchNames: ReadonlyMap<string, string>;
  linkEntries: boolean;
}

function MovementRow({
  movement,
  functional,
  own,
  foreign,
  branchNames,
  linkEntries,
}: MovementRowProps) {
  return (
    <TableRow>
      <TableCell component="th" scope="row">
        <Typography variant="body2" component="span">
          {formatBusinessDate(movement.postingDate, 'short')}
        </Typography>
      </TableCell>
      <TableCell>
        {linkEntries ? (
          <Link
            component={NextLink}
            href={`/accounting/journals/${movement.journalEntryId}`}
            variant="body2"
            sx={{ fontWeight: 700 }}
          >
            {movement.entryNumber}
            <LinkPendingIndicator />
          </Link>
        ) : (
          <Typography variant="body2" component="span">
            {movement.entryNumber}
          </Typography>
        )}
      </TableCell>
      <TableCell>
        <JournalTypeChip type={movement.entryType} />
      </TableCell>
      <TableCell>
        {movement.narrative === null ? (
          '—'
        ) : (
          <TruncatedText value={movement.narrative} maxWidth={NARRATIVE_MAX_WIDTH} />
        )}
        {movement.subledgerReference !== null && (
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
            Sub-ledger reference: {movement.subledgerReference}
          </Typography>
        )}
      </TableCell>
      <TableCell>
        <Typography variant="body2" component="span">
          {branchLabel(movement.branchId, branchNames)}
        </Typography>
      </TableCell>
      <TableCell align="right" sx={AMOUNT_CELL}>
        {amountOrBlank(movement.debit, functional)}
      </TableCell>
      <TableCell align="right" sx={AMOUNT_CELL}>
        {amountOrBlank(movement.credit, functional)}
      </TableCell>
      <TableCell align="right" sx={AMOUNT_CELL}>
        {formatSignedAmount(movement.runningBalanceSigned, functional)}
      </TableCell>
      {foreign && (
        <>
          <TableCell align="right" sx={AMOUNT_CELL}>
            {amountOrBlank(movement.accountCurrencyDebit, own)}
          </TableCell>
          <TableCell align="right" sx={AMOUNT_CELL}>
            {amountOrBlank(movement.accountCurrencyCredit, own)}
          </TableCell>
          <TableCell align="right" sx={AMOUNT_CELL}>
            {formatSignedAmount(movement.accountCurrencyRunningBalanceSigned, own)}
          </TableCell>
        </>
      )}
    </TableRow>
  );
}
