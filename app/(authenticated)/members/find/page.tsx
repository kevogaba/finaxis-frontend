import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, canTenantWide, permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { getOrganisationCountry } from '@/lib/api/lookups';
import { PageHeader } from '@/components/shell/page-header';
import { FindMember } from '@/modules/members/find/components/find-member';
import { membersWorkspace } from '@/modules/members/members-module';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';

export const metadata: Metadata = { title: 'Find a member' };

/** Search for a member. The layout holds the gate, and the URL never holds the search (D3). */
export default async function FindMemberPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);

  return (
    <>
      <PageHeader
        eyebrow={membersWorkspace.name}
        title="Find a member"
        description="Search every member and application by name, member number, identity number or contact."
      />
      {canAnywhere(holder, MEMBER_VIEW) ? (
        <FindMember
          contextOrganisationId={selected.context.organization.id}
          scoped={!canTenantWide(holder, MEMBER_VIEW)}
          country={await getOrganisationCountry()}
        />
      ) : (
        <Paper>
          <ForbiddenState />
        </Paper>
      )}
    </>
  );
}
