import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  ARCHIVED_ROLE_NOTE,
  SYSTEM_ROLE_NOTE,
  canEditRole,
} from '@/modules/administration/roles/role-rules';
import { getRole } from '@/modules/administration/roles/role-service';
import { RoleForm } from '@/modules/administration/roles/components/role-form';

export const metadata: Metadata = { title: 'Edit role' };

interface EditRolePageProps {
  params: Promise<{ roleId: string }>;
}

/** Edit as a page of its own: without the record's tabs and actions, which could leave a half-typed
 * form (docs/ui-patterns.md, Forms). */
export default async function EditRolePage({ params }: EditRolePageProps) {
  const { roleId } = await params;
  if (!UUID_PATTERN.test(roleId)) notFound();
  const [role, selected] = await Promise.all([load(getRole(roleId)), getCurrentContextProfile()]);
  if (!role.ok) {
    if (role.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow="Administration · Roles" title="Edit role" />
        <Paper>
          {role.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={role.problem} />
          )}
        </Paper>
      </>
    );
  }

  const record = role.value;
  const header = (
    <PageHeader
      eyebrow={`Administration · Roles · ${record.roleName}`}
      title="Edit role"
      description="Change the name or replace the description."
    />
  );
  const resolved = selected.kind === 'resolved' ? selected : null;
  if (!canEditRole(record, permissionHolder(resolved?.profile))) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState
            title={record.status === 'ARCHIVED' ? "This role can't be edited" : undefined}
            description={
              record.systemRole
                ? SYSTEM_ROLE_NOTE
                : record.status === 'ARCHIVED'
                  ? ARCHIVED_ROLE_NOTE
                  : undefined
            }
          />
        </Paper>
      </>
    );
  }

  return (
    <>
      {header}
      <SectionCard title="Details">
        <RoleForm
          role={{
            id: record.id,
            roleCode: record.roleCode,
            roleName: record.roleName,
            description: record.description,
          }}
          contextOrganisationId={resolved?.context.organization.id}
        />
      </SectionCard>
    </>
  );
}
