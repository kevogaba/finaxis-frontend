import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { compareAmounts } from '@/lib/accounting/money';
import { shortId } from '@/lib/format';
import { formatShareAmount } from '../../products/share-product-rules';
import type { NomineeParts } from '../buildup-service';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface NomineePartsSectionProps {
  nominees: NomineeParts;
  /** Where to ask for a transfer, `null` for somebody who can't. */
  transferHref: string | null;
}

/** How the shares of a member who died divide among the people they named. Server Component. */
export function NomineePartsSection({ nominees, transferHref }: NomineePartsSectionProps) {
  return (
    <SectionCard
      title="Who receives these shares"
      description={
        nominees.kind === 'failed'
          ? "When a member has died, their shares are divided among the people they named. We couldn't check whether that applies here."
          : 'The member has died. Each part goes by one transfer, to someone who is a member or is applying to be one.'
      }
    >
      {nominees.kind === 'failed' ? (
        <ErrorState problem={nominees.problem} />
      ) : (
        <Divided nominees={nominees} transferHref={transferHref} />
      )}
    </SectionCard>
  );
}

function Divided({
  nominees: { division, names },
  transferHref,
}: {
  nominees: Extract<NomineeParts, { kind: 'read' }>;
  transferHref: string | null;
}) {
  const money = (amount: string) => formatShareAmount(amount, division.currencyCode);
  const nameOf = (partyId: string) => names.get(partyId) ?? `Nominee ${shortId(partyId)}`;
  return (
    <>
      <DescriptionList
        items={[
          { label: 'Shares to divide', value: money(division.total) },
          { label: 'Already transferred', value: money(division.transferred) },
          { label: 'Left to transfer', value: money(division.remaining) },
        ]}
      />
      {compareAmounts(division.undivided, '0') > 0 && (
        <Box sx={{ px: 4, pb: 3 }}>
          <Alert severity="warning" role="note">
            {money(division.undivided)} goes to nobody, because the member&apos;s nominees
            don&apos;t add up to 100%.
          </Alert>
        </Box>
      )}
      {division.parts.length === 0 ? (
        <EmptyState
          title="No nominees"
          description="The member named nobody to receive their shares."
        />
      ) : (
        <TableContainer tabIndex={0} role="region" aria-label="Nominees table">
          <Table aria-label="Nominees" sx={{ minWidth: 560 }}>
            <TableHead>
              <TableRow>
                <TableCell>Nominee</TableCell>
                <TableCell sx={NUMERIC}>Part</TableCell>
                <TableCell sx={NUMERIC}>Amount</TableCell>
                {transferHref !== null && <TableCell sx={NUMERIC}>Action</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {division.parts.map((part) => (
                <TableRow key={part.partyId}>
                  <TableCell component="th" scope="row" sx={{ overflowWrap: 'anywhere' }}>
                    {nameOf(part.partyId)}
                  </TableCell>
                  <TableCell sx={NUMERIC}>{part.percent}%</TableCell>
                  <TableCell sx={NUMERIC}>{money(part.amount)}</TableCell>
                  {transferHref !== null && (
                    <TableCell sx={NUMERIC}>
                      <Link
                        component={NextLink}
                        href={transferHref}
                        aria-label={`Transfer shares to ${nameOf(part.partyId)}`}
                        sx={{ fontWeight: 700 }}
                      >
                        Transfer shares
                      </Link>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </>
  );
}
