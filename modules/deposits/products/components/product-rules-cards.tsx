import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import type { ProductType } from '../deposit-product-contract';
import {
  accessItems,
  DECLARED_YEARLY,
  interestItems,
  isTerm,
  NEVER_WITHDRAWN,
  rateRows,
  setItem,
  type RulesView,
} from '../deposit-product-rules';

/** A version's rules in cards: its interest, its rates, what a member can do with the money, and the
 * accounts it posts to. */
export function ProductRulesCards({
  rules,
  type,
  mappingSetName,
}: {
  rules: RulesView;
  type: ProductType;
  mappingSetName: string;
}) {
  const access = accessItems(rules, type);
  const rates = rateRows(rules.savings?.rateTiers ?? [], rules.currencyCode);
  return (
    <>
      <SectionCard
        title="Interest"
        description={
          rules.savings === null
            ? `${DECLARED_YEARLY}, from what the institution earned. ${NEVER_WITHDRAWN}`
            : undefined
        }
      >
        <DescriptionList items={interestItems(rules)} />
      </SectionCard>
      {rates.length > 0 && (
        <SectionCard title="Rates" description="Interest a year, before tax.">
          <TableContainer tabIndex={0} role="region" aria-label="Rates table">
            <Table aria-label="Rates" sx={{ minWidth: 420 }}>
              <TableHead>
                <TableRow>
                  <TableCell>{isTerm(type) ? 'Amount deposited' : 'Balance'}</TableCell>
                  <TableCell align="right">Rate a year</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rates.map(({ balance, rate }) => (
                  <TableRow key={balance}>
                    <TableCell component="th" scope="row">
                      {balance}
                    </TableCell>
                    <TableCell align="right">{rate}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </SectionCard>
      )}
      {access.length > 0 && (
        <SectionCard title={isTerm(type) ? 'The term' : 'Taking money out and charges'}>
          <DescriptionList items={access} />
        </SectionCard>
      )}
      <SectionCard title="Accounting">
        <DescriptionList items={[setItem(mappingSetName)]} />
      </SectionCard>
    </>
  );
}
