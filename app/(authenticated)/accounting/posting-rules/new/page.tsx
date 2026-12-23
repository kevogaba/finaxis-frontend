import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageHeader } from '@/components/shell/page-header';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { RuleForm } from '@/modules/accounting/posting-rules/components/rule-form';
import { canCreatePostingRule } from '@/modules/accounting/posting-rules/posting-rule-rules';

export const metadata: Metadata = { title: 'New posting rule' };

export default async function NewPostingRulePage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  if (!canCreatePostingRule(permissionHolder(resolved?.profile))) {
    return <PageFailure title="New posting rule" />;
  }
  return (
    <>
      <PageHeader
        eyebrow="Accounting · Posting rules"
        title="New posting rule"
        description="A rule answers one business event. Its versions say which accounts to use, and from when."
      />
      <Paper>
        <RuleForm contextOrganisationId={resolved?.context.organization.id} />
      </Paper>
    </>
  );
}
