import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { EmptyState } from '@/components/data-display/empty-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { AuthorityLimitProposeForm } from '@/modules/administration/authority-limits/components/authority-limit-propose-form';
import {
  PICKER_PAGE_SIZE,
  PICKER_PEOPLE_QUERY,
  pickerNote,
} from '@/modules/administration/authority-limits/authority-limit-rules';
import { listRoles } from '@/modules/administration/roles/role-service';
import { listUsers } from '@/modules/administration/users/user-service';

export const metadata: Metadata = { title: 'New authority limit' };

/** The note under a picker that can't be read: the caller holds no view, or the read failed. */
const UNREADABLE_ROLES = "Roles can't be listed for you, so only a person can be chosen.";
const UNREADABLE_PEOPLE = "People can't be listed for you, so only a role can be chosen.";

export default async function NewAuthorityLimitPage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Administration"
      title="New authority limit"
      description="Cap what a role or person may approve or reverse. A second person decides it before it takes effect."
    />
  );
  const withHeader = (content: ReactNode) => (
    <>
      {header}
      <Paper>{content}</Paper>
    </>
  );

  // The nav hides this page without the code; a direct visit gets the inline state, with no read.
  if (!canAllTenantWide(holder, withViews(['authority_limit.propose']))) {
    return withHeader(<ForbiddenState />);
  }

  // Each picker is read only where the caller may list its records (tenant-wide, as the platform
  // checks them). A picker that can't be read is left empty with its note, and the other still
  // lets a limit be proposed: a missing role.view must not forbid a person limit.
  // ponytail: one page of 100 ACTIVE roles and one of 100 ACTIVE-membership people, by name; past each
  // the form says so (AGENTS.md's sixteenth paging exception; plan 2026-12-22-regulatory-03).
  const [roles, people, currencyCode] = await Promise.all([
    canTenantWide(holder, 'role.view')
      ? load(
          listRoles({
            status: 'ACTIVE',
            sort: { by: 'roleName', dir: 'ASC' },
            page: 0,
            size: PICKER_PAGE_SIZE,
          }),
        )
      : null,
    canTenantWide(holder, 'user.view') ? load(listUsers(PICKER_PEOPLE_QUERY)) : null,
    readFunctionalCurrency(holder, null),
  ]);
  if (currencyCode === null) {
    return withHeader(
      <EmptyState
        title="The institution's currency couldn't be read"
        description="A limit is set in the institution's currency. Refresh the page, or ask an administrator who can see its settings."
      />,
    );
  }

  const roleList = roles?.ok ? roles.value : null;
  const peopleList = people?.ok ? people.value : null;
  const profile = resolved?.profile;
  const canAssignSelf = canAllTenantWide(holder, withViews(['user.assign_self']));
  return withHeader(
    <AuthorityLimitProposeForm
      roles={(roleList?.items ?? []).map((role) => ({ id: role.id, label: role.roleName }))}
      roleNote={
        roleList
          ? pickerNote('role', roleList.page.totalItems, roleList.items.length)
          : UNREADABLE_ROLES
      }
      people={(peopleList?.items ?? []).map((person) => ({
        id: person.id,
        label: `${person.displayName} (${person.email})`,
      }))}
      peopleNote={
        peopleList
          ? pickerNote('person', peopleList.page.totalItems, peopleList.items.length)
          : UNREADABLE_PEOPLE
      }
      defaultSubjectType={roleList && roleList.items.length > 0 ? 'ROLE' : 'USER'}
      currencyCode={currencyCode}
      callerId={profile?.user_id ?? ''}
      canAssignSelf={canAssignSelf}
      heldRoleIds={(profile?.roles ?? [])
        .filter((role) => role.status === 'ACTIVE')
        .map((role) => role.id)}
      contextOrganisationId={resolved?.context.organization.id}
    />,
  );
}
