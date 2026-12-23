import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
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
  getRuleVersion,
  legAccountOptions,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import { formValuesFromVersion } from '@/modules/accounting/posting-rules/version-form-schema';

export const metadata: Metadata = { title: 'Edit rule version' };

interface EditVersionPageProps {
  params: Promise<{ ruleId: string; versionId: string }>;
}

/** Edit a draft. Any other version goes back to its record, which says why it can't be changed. */
export default async function EditRuleVersionPage({ params }: EditVersionPageProps) {
  const { ruleId, versionId } = await params;
  if (!UUID_PATTERN.test(ruleId) || !UUID_PATTERN.test(versionId)) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canWriteVersions(holder)) {
    return <PageFailure title="Edit version" />;
  }

  const read = await load(getRuleVersion(versionId));
  if (!read.ok) {
    if (isPostingRuleNotFound(read.problem.code)) notFound();
    return <PageFailure title="Edit version" problem={read.problem} />;
  }
  const version = read.value;
  if (version.ruleId !== ruleId) notFound();
  const record = `/accounting/posting-rules/${ruleId}/versions/${versionId}`;
  if (version.status !== 'DRAFT') redirect(record);
  const options = await legAccountOptions(
    holder,
    version.legs.flatMap((leg) => (leg.accountId === null ? [] : [leg.accountId])),
  );
  if (!options.ok) return <PageFailure title="Edit version" problem={options.problem} />;

  return (
    <>
      <PageHeader
        eyebrow="Accounting · Posting rules"
        title={`Edit version ${String(version.number)}`}
        description="Saving replaces every leg. Only the person who created the draft can save it."
      />
      <Paper>
        <VersionForm
          ruleId={ruleId}
          draft={{ id: version.id, rowVersion: version.rowVersion }}
          initial={formValuesFromVersion(version)}
          accounts={options.value.accounts}
          truncated={options.value.truncated}
          chartHidden={options.value.hidden}
          cancelHref={record}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </Paper>
    </>
  );
}
