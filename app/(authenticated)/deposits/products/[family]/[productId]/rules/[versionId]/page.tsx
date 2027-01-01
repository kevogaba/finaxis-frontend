import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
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
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { familyInfo, familyOfSlug } from '@/modules/deposits/families';
import { ProductRulesActions } from '@/modules/deposits/products/components/product-rules-actions';
import { ProductRulesCards } from '@/modules/deposits/products/components/product-rules-cards';
import {
  compareRules,
  isTerm,
  productPath,
  rulesActs,
  viewsProducts,
} from '@/modules/deposits/products/deposit-product-rules';
import {
  getCurrentRules,
  getDepositProduct,
  getProductRules,
} from '@/modules/deposits/products/deposit-product-service';
import { withoutComparison } from '@/modules/payments/proposal-acts';
import { mappingSetNames } from '@/modules/shares/products/share-product-service';

export const metadata: Metadata = { title: 'Product rules' };

const TITLE = 'Version';
const RUNNING_KEEP = 'Deposits already running keep the rate they started with.';

interface ProductRulesPageProps {
  params: Promise<{ family: string; productId: string; versionId: string }>;
}

export default async function ProductRulesPage({ params }: ProductRulesPageProps) {
  const { family: slug, productId, versionId } = await params;
  const family = familyOfSlug(slug);
  if (family === null) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const { name: familyName } = familyInfo(family);
  const refused = (problem: Parameters<typeof RecordProblemPage>[0]['problem']) => (
    <RecordProblemPage eyebrow={familyName} title={TITLE} problem={problem} />
  );
  if (!viewsProducts(holder, family)) return refused(null);
  const [product, read, timeZone] = await Promise.all([
    load(getDepositProduct(family, productId)),
    load(getProductRules(family, versionId)),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) return refused(read.problem);
  if (!product.ok) return refused(product.problem);
  const rules = read.value;
  const { name, type } = product.value;
  // An address put together by hand: the version belongs to another product.
  if (rules.productId !== product.value.id) notFound();

  const userId = selected.profile.user_id;
  const isPending = rules.status === 'PENDING';
  const [current, secondPerson, people] = await Promise.all([
    isPending ? load(getCurrentRules(family, productId, holder)) : null,
    switchForOwn(isPending && rules.proposedBy === userId, 'deposit_products', holder),
    resolveUserNames([rules.proposedBy, rules.decidedBy].filter((id) => id !== null)),
  ]);
  const approved = current?.ok ? current.value.approved : null;
  const setName = await mappingSetNames(
    [rules, ...(approved ? [approved] : [])].map(({ mappingSetId }) => mappingSetId),
    holder,
  );
  const comparison = approved ? compareRules(approved, rules, type, setName) : null;
  const unread = current !== null && !current.ok ? current.problem : null;
  const decision = rulesActs(rules, userId, holder, family, secondPerson);
  const { acts, note } = unread === null ? decision : withoutComparison(decision);

  const person = (id: string | null) => (id === null ? '—' : (people.get(id) ?? shortId(id)));
  const at = (iso: string | null) => {
    if (iso === null) return '—';
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const from = formatBusinessDate(rules.effectiveFrom, 'short');
  const to = rules.effectiveTo === null ? null : formatBusinessDate(rules.effectiveTo, 'short');
  const title = `Version ${rules.versionNumber}`;
  const details: DescriptionItem[] = [
    { label: 'In force from', value: from },
    { label: 'In force to', value: to ?? 'Open' },
    { label: 'Proposed by', value: person(rules.proposedBy) },
    { label: `Proposed (${timeZone})`, value: at(rules.proposedAt) },
    ...(isPending
      ? []
      : [
          { label: 'Decided by', value: person(rules.decidedBy) },
          { label: `Decided (${timeZone})`, value: at(rules.decidedAt) },
          { label: 'Decision reason', value: rules.decisionReason ?? '—' },
        ]),
    { label: 'Version ID', value: <CopyIdButton value={rules.id} label="Version ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={{ href: productPath(family, productId), label: `Back to ${name}` }}
        avatar={{ kind: 'icon', icon: <SavingsOutlined /> }}
        eyebrow={`${familyName} · ${name}`}
        title={title}
        subtitle={to === null ? `From ${from}` : `${from} to ${to}`}
        status={<StatusChip value={rules.status} />}
        actions={
          acts.length > 0 ? (
            <ProductRulesActions
              family={family}
              versionId={rules.id}
              subject={title}
              acts={acts}
              approveNote={isTerm(type) ? RUNNING_KEEP : undefined}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {unread !== null && (
          <SectionCard title="What changes">
            <ErrorState problem={unread} />
          </SectionCard>
        )}
        {approved !== null && comparison !== null ? (
          <>
            <SectionCard
              title="What changes"
              description={`Beside version ${approved.versionNumber}, the approved rules.${
                isTerm(type) ? ` ${RUNNING_KEEP}` : ''
              }`}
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
            {comparison.same.length > 0 && (
              <SectionCard title="What stays the same">
                <DescriptionList items={comparison.same} />
              </SectionCard>
            )}
          </>
        ) : (
          <ProductRulesCards
            rules={rules}
            type={type}
            mappingSetName={setName(rules.mappingSetId)}
          />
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
