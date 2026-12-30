import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import type { BackendProfile } from '@/auth/context.types';
import { permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { MemberRecord } from '../member-record-contract';
import { getMember } from '../member-record-service';
import { MemberReadProblem } from './member-read-problem';

/**
 * A form about one member of any status, on a page of its own. `blocked` says why this person can't
 * use it, and they are then never shown it. (`EditDraftPage` is the one for an application.)
 */
export async function MemberFormPage({
  memberId,
  title,
  section,
  blocked,
  children,
}: {
  memberId: string;
  title: string;
  section: string;
  blocked: (member: MemberRecord, profile: BackendProfile) => ReactNode;
  children: (page: {
    member: MemberRecord;
    holder: PermissionHolder;
    contextOrganisationId: string;
  }) => ReactNode | Promise<ReactNode>;
}) {
  if (!UUID_PATTERN.test(memberId)) notFound();
  const [member, selected] = await Promise.all([
    load(getMember(memberId)),
    getCurrentContextProfile(),
  ]);
  if (selected.kind !== 'resolved') return null;
  const alone = (eyebrow: string, content: ReactNode) => (
    <>
      <PageHeader eyebrow={eyebrow} title={title} />
      <Paper>{content}</Paper>
    </>
  );
  if (!member.ok) {
    if (member.problem.code === 'resource_not_found') notFound();
    return alone(
      'Members',
      member.problem.code === 'forbidden' ? (
        <ForbiddenState description="You don't have access to this member." />
      ) : (
        <MemberReadProblem problem={member.problem} />
      ),
    );
  }
  const eyebrow = `Members · ${member.value.displayName}`;
  const reason = blocked(member.value, selected.profile);
  if (reason) return alone(eyebrow, reason);
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} />
      <SectionCard title={section}>
        {await children({
          member: member.value,
          holder: permissionHolder(selected.profile),
          contextOrganisationId: selected.context.organization.id,
        })}
      </SectionCard>
    </>
  );
}
