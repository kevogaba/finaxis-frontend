import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getRegulatoryProfile } from '@/modules/administration/regulatory-profile/profile-service';
import { RegulatoryProfileView } from '@/modules/administration/regulatory-profile/components/regulatory-profile-view';

export const metadata: Metadata = { title: 'Regulatory profile' };

export default async function RegulatoryProfilePage() {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow="Administration"
      title="Regulatory profile"
      description="The regulatory rules that apply to your institution. Read only: a platform administrator sets the pack."
    />
  );

  // The nav hides this page without regulatory_policy.view; a direct visit gets the inline state
  // (and keeps the page's h1), with no backend call.
  if (!canTenantWide(holder, 'regulatory_policy.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const profile = await load(getRegulatoryProfile());
  if (profile.ok) {
    return (
      <>
        {header}
        <RegulatoryProfileView profile={profile.value} />
      </>
    );
  }

  // The two refusals the platform names for an institution with no pack in force (ADR 0060 W3), and
  // its forbidden refusal. Any other failure is the usual error state.
  const { code } = profile.problem;
  return (
    <>
      {header}
      {code === 'regulatory.binding_missing' ? (
        <Paper>
          <EmptyState
            title="No regulatory pack yet"
            description="No regulatory pack is in force for your institution yet. A platform administrator binds one."
          />
        </Paper>
      ) : code === 'regulatory.pack_version_missing' ? (
        <Paper>
          <EmptyState
            title="No pack version in force"
            description="Your institution's pack has no version in force on the business date."
          />
        </Paper>
      ) : code === 'forbidden' ? (
        // A read the platform refused (the users and roles pages do the same): no error to retry.
        <Paper>
          <ForbiddenState />
        </Paper>
      ) : (
        <Paper>
          <ErrorState problem={profile.problem} />
        </Paper>
      )}
    </>
  );
}
