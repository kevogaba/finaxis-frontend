import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { PreviewVersionForm } from '@/modules/accounting/posting-rules/components/preview-version-form';
import { ShapeProblems } from '@/modules/accounting/posting-rules/components/shape-problems';
import { legShapeProblems } from '@/modules/accounting/posting-rules/leg-shape';
import {
  canReadPostingRules,
  isPostingRuleNotFound,
} from '@/modules/accounting/posting-rules/posting-rule-rules';
import {
  approvedMappingSets,
  getPostingRule,
  getRuleVersion,
  ruleAccounts,
  ruleFunctionalCurrency,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import { factPrompts } from '@/modules/accounting/posting-rules/sample-facts';

export const metadata: Metadata = { title: 'Preview rule version' };

interface PreviewVersionPageProps {
  params: Promise<{ ruleId: string; versionId: string }>;
}

/** What a version, in any status, would post for sample amounts. */
export default async function PreviewRuleVersionPage({ params }: PreviewVersionPageProps) {
  const { ruleId, versionId } = await params;
  if (!UUID_PATTERN.test(ruleId) || !UUID_PATTERN.test(versionId)) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canReadPostingRules(holder)) return <PageFailure title="Preview version" />;

  const [rule, read] = await Promise.all([
    load(getPostingRule(ruleId)),
    load(getRuleVersion(versionId)),
  ]);
  for (const result of [rule, read]) {
    if (result.ok) continue;
    if (isPostingRuleNotFound(result.problem.code)) notFound();
    return <PageFailure title="Preview version" problem={result.problem} />;
  }
  if (!rule.ok || !read.ok || read.value.ruleId !== ruleId) notFound();
  const version = read.value;

  const usesRoles = version.legs.some((leg) => leg.accountRole !== null);
  const [accounts, functionalCurrency, mappingSets] = await Promise.all([
    holdsAccountingCode(holder, 'gl_account.view')
      ? ruleAccounts(version.legs.flatMap((leg) => (leg.accountId === null ? [] : [leg.accountId])))
      : new Map<string, never>(),
    ruleFunctionalCurrency(holder),
    usesRoles ? approvedMappingSets() : null,
  ]);
  const problems = legShapeProblems(version.legs);

  return (
    <>
      <PageHeader
        eyebrow="Accounting · Posting rules"
        title={`Preview version ${String(version.number)}`}
        description={`Of ${rule.value.code}. Enter a sample for each amount the legs use to see the lines they would post. Nothing is posted or kept.`}
        actions={
          <HeaderActions
            subject={`Version ${String(version.number)}`}
            secondary={{
              id: 'back',
              label: 'Back to version',
              href: `/accounting/posting-rules/${ruleId}/versions/${versionId}`,
            }}
          />
        }
      />
      <PageStack>
        {problems.length > 0 ? (
          <ShapeProblems problems={problems} />
        ) : (
          <PreviewVersionForm
            versionId={version.id}
            prompts={factPrompts(
              version.legs,
              accounts,
              rule.value.currencyCode ?? functionalCurrency,
            )}
            functionalCurrency={functionalCurrency}
            usesRoles={usesRoles}
            mappingSets={mappingSets}
            contextOrganisationId={resolved?.context.organization.id}
          />
        )}
      </PageStack>
    </>
  );
}
