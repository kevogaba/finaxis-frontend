import { DescriptionList } from '@/components/data-display/description-list';
import { RuleChangesTable } from '@/components/data-display/rule-changes-table';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import type { LoanVersion } from '../loan-product-contract';
import { formatMoney } from '../loan-product-rules';
import { getLoanQuote } from '../loan-product-service';
import { exampleLoan, quoteFigures } from '../loan-quote-rules';

/** One loan under the rules that wait, beside the approved ones, so that an approver sees what a rate
 * or a fee comes to. It decides nothing, so a quote that can't be had leaves it out. */
export async function LoanExample({
  version,
  approved,
}: {
  version: LoanVersion;
  approved: LoanVersion | null;
}) {
  const versions = approved ? [approved, version] : [version];
  const loan = exampleLoan(versions.map(({ rules }) => rules));
  if (loan === null) return null;
  const [figures, others] = (
    await Promise.all(
      versions.map(async ({ id, rules }) => {
        const quote = await load(getLoanQuote(id, { ...loan, startsOn: null }));
        return quote.ok ? quoteFigures(quote.value, rules.frequency) : null;
      }),
    )
  ).toReversed();
  if (!figures || others === null) return null;
  const sameLoan = approved === null || approved.rules.frequency === version.rules.frequency;
  return (
    <SectionCard
      title="An example"
      description={`${formatMoney(loan.amount, version.currencyCode)} in ${loan.instalments} instalments, paid out on the business date.`}
    >
      {others === undefined ? (
        <DescriptionList items={figures} />
      ) : (
        <RuleChangesTable
          label="An example"
          subject="Figure"
          changes={figures.map(({ label, value }, index) => ({
            label: index > 0 || sameLoan ? label : 'Each instalment',
            before: others[index]?.value ?? '—',
            after: value,
          }))}
        />
      )}
    </SectionCard>
  );
}
