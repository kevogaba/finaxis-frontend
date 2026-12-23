import type { Metadata } from 'next';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { DryRunForm } from '@/modules/accounting/posting-rules/components/dry-run-form';
import { NotUsedYet } from '@/modules/accounting/posting-rules/components/not-used-yet';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { canReadPostingRules } from '@/modules/accounting/posting-rules/posting-rule-rules';
import {
  approvedMappingSets,
  getPostingRule,
  getRuleVersion,
  listRuleVersions,
  ruleAccounts,
  ruleFunctionalCurrency,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import { blankFact, factPrompts } from '@/modules/accounting/posting-rules/sample-facts';
import { windowState } from '@/modules/accounting/posting-rules/version-window';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Dry run' };

interface DryRunPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The rule the person came from, and the amounts of its version in force. A failed read only
 * leaves the form blank. */
async function startingFrom(ruleId: string, businessDate: string | null, readsChart: boolean) {
  const [rule, versions] = await Promise.all([
    load(getPostingRule(ruleId)),
    load(listRuleVersions(ruleId, { cursor: null, size: 100 })),
  ]);
  if (!rule.ok) return null;
  // Without a business date, or with nothing in force yet, the approved version's amounts still help.
  const all = versions.ok ? versions.value.items : [];
  const inForce =
    all.find((version) => windowState(version, businessDate) === 'current') ??
    all.find((version) => version.status === 'ACTIVE');
  const version = inForce ? await load(getRuleVersion(inForce.id)) : null;
  const legs = version?.ok ? version.value.legs : [];
  const accounts = readsChart
    ? await ruleAccounts(legs.flatMap((leg) => (leg.accountId === null ? [] : [leg.accountId])))
    : new Map<string, never>();
  return { rule: rule.value, legs, accounts };
}

/** What an event would post on a date. */
export default async function DryRunPage({ searchParams }: DryRunPageProps) {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canReadPostingRules(holder)) return <PageFailure title="Dry run" />;

  const { rule: ruleParam } = await searchParams;
  const [date, functionalCurrency, mappingSets] = await Promise.all([
    load(getBusinessDate()),
    ruleFunctionalCurrency(holder),
    approvedMappingSets(),
  ]);
  const businessDate = date.ok ? date.value.date : null;
  const from =
    typeof ruleParam === 'string' && UUID_PATTERN.test(ruleParam)
      ? await startingFrom(ruleParam, businessDate, holdsAccountingCode(holder, 'gl_account.view'))
      : null;
  const facts = from
    ? factPrompts(from.legs, from.accounts, from.rule.currencyCode ?? functionalCurrency).map(
        blankFact,
      )
    : [];

  return (
    <>
      <PageHeader
        eyebrow="Accounting · Posting rules"
        title="Dry run"
        description="Give an event, a date and its amounts to see which rule answers and what it would post. Nothing is posted or kept."
      />
      <PageStack>
        <NotUsedYet />
        <DryRunForm
          initial={{
            eventCode: from?.rule.eventCode ?? '',
            productClass: from?.rule.productClass ?? '',
            postingDate: businessDate === null ? '' : fromWireDate(businessDate),
            facts:
              facts.length > 0
                ? facts
                : [blankFact({ code: '', currencyCode: functionalCurrency ?? '' })],
          }}
          functionalCurrency={functionalCurrency}
          mappingSets={mappingSets}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </PageStack>
    </>
  );
}
