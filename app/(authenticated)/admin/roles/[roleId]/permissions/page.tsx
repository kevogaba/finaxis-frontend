import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import AddModeratorOutlined from '@mui/icons-material/AddModeratorOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatInstant } from '@/lib/format';
import {
  canGrantPermissions,
  canRemovePermissions,
  grantableOptions,
  HELD_ROLE,
  HELD_ROLE_UNKNOWN,
  heldRoleState,
  type HeldRole,
  treatAsHeld,
  neededByNames,
} from '@/modules/administration/roles/role-rules';
import {
  getPermissionCatalogue,
  getRole,
  holdsRole,
  listGrantedCodes,
  listRolePermissions,
} from '@/modules/administration/roles/role-service';
import { GrantPermissionsButton } from '@/modules/administration/roles/components/role-permission-actions';
import { RolePermissionsTable } from '@/modules/administration/roles/components/role-permissions-table';

export const metadata: Metadata = { title: 'Role permissions' };

interface RolePermissionsPageProps {
  params: Promise<{ roleId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function RolePermissionsPage({
  params,
  searchParams,
}: RolePermissionsPageProps) {
  const { roleId } = await params;
  const query = toSearchParams(await searchParams);
  const [role, selected, grants, catalogue, timeZone] = await Promise.all([
    load(getRole(roleId)), // cached: the layout's read
    getCurrentContextProfile(),
    load(listRolePermissions(roleId, parsePaging(query, 10))),
    // Cached and failure-tolerant: null without permission.view, so names fall back to codes.
    getPermissionCatalogue(),
    getOrganisationTimeZone(),
  ]);
  if (!role.ok) return null; // the layout renders the failure

  const record = role.value;
  const resolved = selected.kind === 'resolved' ? selected : null;
  const profile = resolved?.profile;
  const holder = permissionHolder(profile);
  // I2: the organisation this page rendered with, carried by every mutation surface below.
  const contextOrganisationId = resolved?.context.organization.id;
  const offered = canGrantPermissions(record, holder, false);
  // Whether you hold it, as the layout reads it (#342; one cached read for a DISABLED role).
  // An unreadable answer is not "no": the platform refuses a holder without `user.assign_self`.
  const inProfile = profile?.roles.some((held) => held.id === record.id) ?? false;
  const tenantWideView = canTenantWide(holder, 'role_assignment.view');
  const held: HeldRole =
    offered && profile !== undefined
      ? heldRoleState({
          inProfile,
          status: record.status,
          tenantWideView,
          read:
            !inProfile && record.status === 'DISABLED' && tenantWideView
              ? await holdsRole(record.id, profile.user_id)
              : undefined,
        })
      : 'not-held';
  const gateHeld = treatAsHeld(held, holder);
  const canGrant = catalogue !== null && canGrantPermissions(record, holder, gateHeld);
  // Offered to your codes but refused because you hold it: shown disabled with the reason.
  const grantBlocked = offered && !canGrantPermissions(record, holder, gateHeld);
  const canRemove = canRemovePermissions(record, holder);
  // One bounded read, only when the drawer or Remove is on offer (Ruling 6): Remove needs it to
  // know which views a granted mutation still needs.
  const granted = canGrant || canRemove ? await listGrantedCodes(roleId) : null;

  const card = (content: ReactNode) => (
    <SectionCard
      title="Permissions"
      description={
        record.systemRole
          ? "System roles are immutable: their permissions can't be changed."
          : record.status === 'ARCHIVED'
            ? "This role is archived: its permissions are kept for history and can't be changed."
            : 'Granted permissions take effect immediately for everyone holding this role.'
      }
      actions={
        canGrant && granted ? (
          <GrantPermissionsButton
            roleId={roleId}
            roleName={record.roleName}
            available={grantableOptions(catalogue.items, granted)}
            truncated={catalogue.page.hasNext}
            contextOrganisationId={contextOrganisationId}
          />
        ) : grantBlocked ? (
          <BlockedButton
            label="Grant permissions"
            reason={held === 'unknown' ? HELD_ROLE_UNKNOWN : HELD_ROLE}
            startIcon={<AddModeratorOutlined />}
          />
        ) : undefined
      }
    >
      {content}
    </SectionCard>
  );

  if (!grants.ok) {
    return card(
      grants.problem.code === 'forbidden' ? (
        <ForbiddenState />
      ) : (
        <ErrorState problem={grants.problem} />
      ),
    );
  }
  const redirectPage = lastPageIfPastEnd(grants.value.page);
  if (redirectPage !== null) {
    redirect(
      hrefWith(`/admin/roles/${roleId}/permissions`, query, {
        page: redirectPage === 0 ? null : String(redirectPage),
      }),
    );
  }

  const byCode = new Map(
    catalogue?.items.map((permission) => [permission.code, permission] as const),
  );
  const rows = grants.value.items.map((grant) => {
    const permission = byCode.get(grant.permissionCode);
    const when = formatInstant(grant.grantedAt, timeZone);
    return {
      grantId: grant.id,
      code: grant.permissionCode,
      name: permission?.name ?? null,
      module: permission?.module ?? null,
      risk: permission?.risk ?? null,
      grantedAt: `${when.date} · ${when.time}`,
      neededBy: neededByNames(grant.permissionCode, granted ?? [], byCode),
    };
  });

  return card(
    rows.length === 0 ? (
      <EmptyState
        title="No permissions granted"
        description={
          record.systemRole
            ? 'This system role grants no permissions.'
            : record.status === 'ARCHIVED'
              ? 'This archived role granted no permissions.'
              : 'Holders of this role can do nothing yet. Grant permissions to give them access.'
        }
      />
    ) : (
      <>
        <RolePermissionsTable
          rows={rows}
          roleId={roleId}
          canRemove={canRemove}
          timeZone={timeZone}
          contextOrganisationId={contextOrganisationId}
        />
        <TablePaginationBar page={grants.value.page} />
      </>
    ),
  );
}
