import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { RuleChangesTable } from '@/components/data-display/rule-changes-table';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { compareItems } from '@/lib/rule-changes';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { LoanExample } from '@/modules/lending/products/components/loan-example';
import { LoanRulesActions } from '@/modules/lending/products/components/loan-rules-actions';
import { LoanRulesCards } from '@/modules/lending/products/components/loan-rules-cards';
import {
  productPath,
  ruleItems,
  rulesActs,
  RUNNING_KEEP,
  SECURITY_NOTE,
  viewsProducts,
  waitsForSecurity,
} from '@/modules/lending/products/loan-product-rules';
import {
  getCurrentRules,
  getLoanProduct,
  getLoanVersion,
  policyNames,
} from '@/modules/lending/products/loan-product-service';
import { withoutComparison } from '@/modules/payments/proposal-acts';
import type { LoanVersion } from '@/modules/lending/products/loan-product-contract';
import { mappingSetNames } from '@/modules/shares/products/share-product-service';

export const metadata: Metadata = { title: 'Product rules' };

const TITLE = 'Version';

interface LoanRulesPageProps {
  params: Promise<{ productId: string; versionId: string }>;
}

export default async function LoanRulesPage({ params }: LoanRulesPageProps) {
  const { productId, versionId } = await params;
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const refused = (problem: Parameters<typeof RecordProblemPage>[0]['problem']) => (
    <RecordProblemPage eyebrow="Loans · Products" title={TITLE} problem={problem} />
  );
  if (!viewsProducts(holder)) return refused(null);
  const [product, read, timeZone] = await Promise.all([
    load(getLoanProduct(productId)),
    load(getLoanVersion(versionId)),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) return refused(read.problem);
  if (!product.ok) return refused(product.problem);
  const version = read.value;
  const { name } = product.value;
  // An address put together by hand: the version belongs to another product.
  if (version.productId !== product.value.id) notFound();

  const userId = selected.profile.user_id;
  const isPending = version.status === 'PENDING';
  const [current, secondPerson, people] = await Promise.all([
    isPending ? load(getCurrentRules(productId)) : null,
    switchForOwn(isPending && version.proposedBy === userId, 'loan_products', holder),
    resolveUserNames([version.proposedBy, version.decidedBy].filter((id) => id !== null)),
  ]);
  const approved = current?.ok ? current.value.approved : null;
  const compared = [version, ...(approved ? [approved] : [])].map(({ rules }) => rules);
  const [setName, policyName] = await Promise.all([
    mappingSetNames(
      compared.map(({ mappingSetId }) => mappingSetId),
      holder,
    ),
    policyNames(
      compared.map(({ policyId }) => policyId),
      holder,
    ),
  ]);
  const namesOf = ({ rules }: LoanVersion) => ({
    mappingSet: setName(rules.mappingSetId),
    policy: policyName(rules.policyId),
  });
  const itemsOf = (one: LoanVersion) => ruleItems(one.rules, one.currencyCode, namesOf(one));
  const comparison = approved ? compareItems(itemsOf(approved), itemsOf(version)) : null;
  const unread = current !== null && !current.ok ? current.problem : null;
  const decision = rulesActs(version, userId, holder, secondPerson);
  const { acts, note } = unread === null ? decision : withoutComparison(decision);

  const person = (id: string | null) => (id === null ? '—' : (people.get(id) ?? shortId(id)));
  const at = (iso: string | null) => {
    if (iso === null) return '—';
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const from = formatBusinessDate(version.effectiveFrom, 'short');
  const to = version.effectiveTo === null ? null : formatBusinessDate(version.effectiveTo, 'short');
  const title = `Version ${version.versionNumber}`;
  const details: DescriptionItem[] = [
    { label: 'In force from', value: from },
    { label: 'In force to', value: to ?? 'Open' },
    { label: 'Proposed by', value: person(version.proposedBy) },
    { label: `Proposed (${timeZone})`, value: at(version.proposedAt) },
    ...(isPending
      ? []
      : [
          { label: 'Decided by', value: person(version.decidedBy) },
          { label: `Decided (${timeZone})`, value: at(version.decidedAt) },
          { label: 'Decision reason', value: version.decisionReason ?? '—' },
        ]),
    { label: 'Version ID', value: <CopyIdButton value={version.id} label="Version ID" /> },
  ];
  const example =
    isPending && unread === null ? <LoanExample version={version} approved={approved} /> : null;
  return (
    <>
      <RecordHero
        back={{ href: productPath(productId), label: `Back to ${name}` }}
        avatar={{ kind: 'icon', icon: <RequestQuoteOutlined /> }}
        eyebrow={`Loans · ${name}`}
        title={title}
        subtitle={to === null ? `From ${from}` : `${from} to ${to}`}
        status={<StatusChip value={version.status} />}
        actions={
          acts.length > 0 ? (
            <LoanRulesActions
              versionId={version.id}
              subject={title}
              acts={acts}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {comparison !== null && waitsForSecurity(version.rules) && (
          <Alert severity="warning">{SECURITY_NOTE}</Alert>
        )}
        {unread !== null && (
          <SectionCard title="What changes">
            <ErrorState problem={unread} />
          </SectionCard>
        )}
        {approved !== null && comparison !== null ? (
          <>
            <SectionCard
              title="What changes"
              description={`Beside version ${approved.versionNumber}, the approved rules. ${RUNNING_KEEP}`}
            >
              {comparison.changes.length > 0 ? (
                <RuleChangesTable changes={comparison.changes} />
              ) : (
                <EmptyState
                  title="Only the dates differ"
                  description="Every rule stays as it is approved now."
                />
              )}
            </SectionCard>
            {example}
            {comparison.same.length > 0 && (
              <SectionCard title="What stays the same">
                <DescriptionList items={comparison.same} />
              </SectionCard>
            )}
          </>
        ) : (
          <>
            {example}
            <LoanRulesCards
              rules={version.rules}
              currencyCode={version.currencyCode}
              names={namesOf(version)}
            />
          </>
        )}
        <SectionCard
          title="Details"
          description="When they apply, and who proposed and decided them."
        >
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
