import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { formatAmount, trimTrailingZeros } from '@/lib/accounting/money';
import { shortId } from '@/lib/format';
import { labelFor, NORMAL_BALANCES } from '../../reference-data';
import { functionalValue, totalsOf, type SimulationState } from '../simulation';

interface SimulationResultProps {
  state: SimulationState;
  /** The form no longer holds the values this answer is for. */
  outdated: boolean;
}

/** The answer of a preview or a dry run: the first problem, then the lines a posting would write. */
export function SimulationResult({ state, outdated }: SimulationResultProps) {
  if (!state.ok) {
    return (
      <Alert severity="error">
        {state.formError}
        {state.requestId && ` Reference: ${state.requestId}`}
      </Alert>
    );
  }
  const { legs, problem, functionalCurrency, otherCurrency, settles, version } = state.simulation;
  // A reader without a view of the organisation doesn't know its currency; a rate still tells.
  const foreign = legs.some(
    (leg) =>
      leg.rate !== null || (functionalCurrency !== null && leg.currencyCode !== functionalCurrency),
  );
  const totals = totalsOf(legs, functionalCurrency);
  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      {outdated && (
        <Alert severity="info">
          You changed the form after this result. Run it again to see what the new values do.
        </Alert>
      )}
      {problem ? (
        <Alert severity="warning">A posting would be refused. {problem}</Alert>
      ) : (
        <Alert severity="success">
          Debits and credits are equal, and no problem was found. Nothing was posted.
        </Alert>
      )}
      {otherCurrency && (
        <Alert severity="warning">
          The rule is for another currency, so it wouldn&apos;t answer an event with these amounts.
        </Alert>
      )}
      {version && (
        <Typography>
          Answered by{' '}
          <Link component={NextLink} href={version.href}>
            {version.label}
          </Link>
          .
        </Typography>
      )}
      {legs.length > 0 && (
        <SectionCard
          title="What it would post"
          description={
            totals && functionalCurrency
              ? `Debits ${formatAmount(totals.debits, functionalCurrency)}, credits ${formatAmount(totals.credits, functionalCurrency)}.`
              : undefined
          }
        >
          <TableContainer tabIndex={0} role="region" aria-label="Lines table">
            <Table aria-label="Lines" sx={{ minWidth: foreign ? 720 : 560 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Account</TableCell>
                  <TableCell>Side</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  {foreign && <TableCell align="right">Rate</TableCell>}
                  {foreign && <TableCell align="right">Value in your own currency</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {legs.map((leg, index) => {
                  const value = functionalValue(leg, functionalCurrency);
                  const notes = [
                    leg.narrative,
                    leg.reference === null ? null : `Position ${leg.reference}`,
                  ].filter((note) => note !== null);
                  return (
                    <TableRow key={index}>
                      <TableCell>
                        {leg.accountLabel ?? `Account ${shortId(leg.accountId)}`}
                        {notes.length > 0 && (
                          <Typography
                            variant="body2"
                            sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}
                          >
                            {notes.join(' · ')}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>{labelFor(NORMAL_BALANCES, leg.side)}</TableCell>
                      <TableCell align="right">
                        {formatAmount(leg.amount, leg.currencyCode)}
                      </TableCell>
                      {foreign && (
                        <TableCell align="right">
                          {leg.rate === null ? '—' : trimTrailingZeros(leg.rate)}
                        </TableCell>
                      )}
                      {foreign && (
                        <TableCell align="right">
                          {value === null || functionalCurrency === null
                            ? '—'
                            : formatAmount(value, functionalCurrency)}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </SectionCard>
      )}
      {settles && legs.length > 0 && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          A leg that settles a foreign balance shows at the rate you gave. The posting uses its
          value in the books, and adds the realised gain or loss as a line of its own.
        </Typography>
      )}
    </Box>
  );
}
