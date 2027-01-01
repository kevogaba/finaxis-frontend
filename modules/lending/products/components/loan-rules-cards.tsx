import Alert from '@mui/material/Alert';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import type { LoanRules } from '../loan-product-contract';
import {
  amountItems,
  checkItems,
  officeItems,
  repayItems,
  SECURITY_NOTE,
  securityItems,
  waitsForSecurity,
  type Names,
} from '../loan-product-rules';

/** A version's rules in cards, in the order a member asks about them. */
export function LoanRulesCards({
  rules,
  currencyCode,
  names,
}: {
  rules: LoanRules;
  currencyCode: string;
  names: Names;
}) {
  const checks = checkItems(rules, currencyCode);
  return (
    <>
      {waitsForSecurity(rules) && <Alert severity="warning">{SECURITY_NOTE}</Alert>}
      <SectionCard title="Amount and interest">
        <DescriptionList items={amountItems(rules, currencyCode)} />
      </SectionCard>
      <SectionCard title="Repaying">
        <DescriptionList items={repayItems(rules, currencyCode)} />
      </SectionCard>
      {checks.length > 0 && (
        <SectionCard
          title="Who qualifies"
          description="Checked when an application is appraised. The stricter of this and the by-laws counts."
        >
          <DescriptionList items={checks} />
        </SectionCard>
      )}
      <SectionCard title="Security and charges">
        <DescriptionList items={securityItems(rules, currencyCode)} />
      </SectionCard>
      <SectionCard title="Decision and accounting">
        <DescriptionList items={officeItems(rules, names)} />
      </SectionCard>
    </>
  );
}
