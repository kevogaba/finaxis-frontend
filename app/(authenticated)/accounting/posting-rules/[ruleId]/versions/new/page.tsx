import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { VersionForm } from '@/modules/accounting/posting-rules/components/version-form';
import {
  canWriteVersions,
  isPostingRuleNotFound,
} from '@/modules/accounting/posting-rules/posting-rule-rules';
import {
  getPostingRule,
  getRuleVersion,
  legAccountOptions,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import { formValuesFromVersion } from '@/modules/accounting/posting-rules/version-form-schema';

export const metadata: Metadata = { title: 'New rule version' };

interface NewVersionPageProps {
  params: Promise<{ ruleId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Create a draft version. `?from=<version id>` starts it with that version's legs; the first day and
 * the description start blank, since they belong to the new version. */
export default async function NewRuleVersionPage({ params, searchParams }: NewVersionPageProps) {
  const { ruleId } = await params;
  const { from } = await searchParams;
  if (!UUID_PATTERN.test(ruleId)) notFound();
  const sourceId = typeof from === 'string' && UUID_PATTERN.test(from) ? from : null;
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canWriteVersions(holder)) {
    return <PageFailure title="New version" />;
  }

  const [rule, read] = await Promise.all([
    load(getPostingRule(ruleId)),
    sourceId === null ? null : load(getRuleVersion(sourceId)),
  ]);
  if (!rule.ok) {
    if (isPostingRuleNotFound(rule.problem.code)) notFound();
    return <PageFailure title="New version" problem={rule.problem} />;
  }
  const source = read?.ok && read.value.ruleId === rule.value.id ? read.value : null;
  const options = await legAccountOptions(
    holder,
    source?.legs.flatMap((leg) => (leg.accountId === null ? [] : [leg.accountId])) ?? [],
  );
  if (!options.ok) return <PageFailure title="New version" problem={options.problem} />;

  return (
    <>
      <PageHeader
        eyebrow="Accounting · Posting rules"
        title="New version"
        description={`Of ${rule.value.code}, ${rule.value.name}. It starts as a draft, and someone else must approve it.`}
      />
      <PageStack>
        {source && (
          <Alert severity="info">
            The legs are copied from version {source.number}. Choose the first day, then change what
            you need.
          </Alert>
        )}
        {sourceId !== null && source === null && (
          <Alert severity="warning">
            We couldn&apos;t read the version to copy, so this form starts empty. Go back and try
            again if you need its legs.
          </Alert>
        )}
        <Paper>
          <VersionForm
            ruleId={rule.value.id}
            initial={
              source
                ? { ...formValuesFromVersion(source), effectiveFrom: '', description: '' }
                : undefined
            }
            accounts={options.value.accounts}
            truncated={options.value.truncated}
            chartHidden={options.value.hidden}
            cancelHref={`/accounting/posting-rules/${rule.value.id}`}
            contextOrganisationId={resolved?.context.organization.id}
          />
        </Paper>
      </PageStack>
    </>
  );
}
