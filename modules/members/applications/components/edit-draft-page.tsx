import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import type { BackendProfile } from '@/auth/context.types';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { MemberReadProblem } from '../../record/components/member-read-problem';
import type { MemberIdentifiers, MemberRecord } from '../../record/member-record-contract';
import { getMember, getMemberIdentifiers } from '../../record/member-record-service';
import { draftEditBlock, ERASED, NOT_AUTHOR, type DraftEditBlock } from '../application-rules';

const BLOCKED: Record<
  Exclude<DraftEditBlock, 'unknown'>,
  { title?: string; description: string }
> = {
  'not-draft': {
    title: "This application can't be changed",
    description: 'Only a draft can be changed.',
  },
  erased: { title: "This application can't be changed", description: ERASED },
  'no-access': { description: "Your role doesn't let you change this application." },
  'select-branch': {
    title: 'Choose your branch first',
    description:
      "You change applications at your own branch. Choose it beside the institution's name at the top, then open this page again.",
  },
  'not-author': { title: "This application isn't yours to change", description: NOT_AUTHOR },
};

interface EditDraftPageProps {
  memberId: string;
  /** What the page edits, e.g. "Edit personal details". */
  title: string;
  description?: string;
  /** The form's card; none for a form in steps, which brings its own. */
  section?: string;
  children: (draft: {
    member: MemberRecord;
    identifiers: MemberIdentifiers;
    profile: BackendProfile;
    contextOrganisationId: string;
  }) => ReactNode | Promise<ReactNode>;
}

/**
 * One section of a draft on a page of its own, for its author. Anyone else who opens the address is
 * told why they can't change it, and is never shown the form.
 */
export async function EditDraftPage({
  memberId,
  title,
  description,
  section,
  children,
}: EditDraftPageProps) {
  if (!UUID_PATTERN.test(memberId)) notFound();
  const [member, identifiers, selected] = await Promise.all([
    load(getMember(memberId)),
    load(getMemberIdentifiers(memberId)),
    getCurrentContextProfile(),
  ]);
  if (selected.kind !== 'resolved') return null;

  if (!member.ok) {
    if (member.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow="Members · Applications" title={title} />
        <Paper>
          {member.problem.code === 'forbidden' ? (
            <ForbiddenState description="You don't have access to this application." />
          ) : (
            <MemberReadProblem problem={member.problem} />
          )}
        </Paper>
      </>
    );
  }

  const header = (
    <PageHeader
      eyebrow={`Members · Applications · ${member.value.displayName}`}
      title={title}
      description={description}
    />
  );
  const block = draftEditBlock(
    member.value,
    identifiers.ok ? identifiers.value : null,
    permissionHolder(selected.profile),
  );
  if (block !== null || !identifiers.ok) {
    return (
      <>
        {header}
        <Paper>
          {block !== null && block !== 'unknown' ? (
            <ForbiddenState {...BLOCKED[block]} />
          ) : (
            !identifiers.ok && <MemberReadProblem problem={identifiers.problem} />
          )}
        </Paper>
      </>
    );
  }

  const form = await children({
    member: member.value,
    identifiers: identifiers.value,
    profile: selected.profile,
    contextOrganisationId: selected.context.organization.id,
  });
  return (
    <>
      {header}
      {section === undefined ? form : <SectionCard title={section}>{form}</SectionCard>}
    </>
  );
}
