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
import type { MemberRecord } from '../../record/member-record-contract';
import { getMember } from '../../record/member-record-service';
import { proposalBlock, type ProposalBlock } from '../../changes/propose';
import { ERASED, NOT_AUTHOR, type DraftEditBlock } from '../application-rules';
import { editBlockFor } from '../draft-access';

interface Blocked {
  title?: string;
  description: string;
}
const BLOCKED: Record<DraftEditBlock, Blocked> = {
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

const PROPOSAL_BLOCKED: Record<ProposalBlock, Blocked> = {
  'not-changeable': {
    title: "This record can't be changed",
    description: 'They are no longer a member.',
  },
  erased: {
    title: "This record can't be changed",
    description: "This person's details were erased on request.",
  },
  pending: {
    title: 'Another change is waiting',
    description:
      'A member has one change at a time. See it under Changes on their record, and propose this one once it is decided.',
  },
  'no-access': { description: "Your role doesn't let you propose changes to this member." },
  'select-branch': {
    title: 'Choose your branch first',
    description:
      "You propose changes at the member's branch. Choose it beside the institution's name at the top, then open this page again.",
  },
};

const SECOND_PERSON = 'Nothing changes on the record until a second person approves it.';

interface EditDraftPageProps {
  memberId: string;
  /** What the page edits, e.g. "Edit personal details". */
  title: string;
  description?: string;
  /** The form's card; none for a form in steps, which brings its own. */
  section?: string;
  /** Whether the page also proposes a change to a member already admitted. */
  proposable?: boolean;
  /** Whether the form of a change brings its own card, whatever `section` says of a draft's. */
  framedChange?: boolean;
  children: (draft: {
    member: MemberRecord;
    profile: BackendProfile;
    contextOrganisationId: string;
    /** Whether what is saved is a change for a second person to approve. */
    proposes: boolean;
  }) => ReactNode | Promise<ReactNode>;
}

/**
 * One section of a record on a page of its own: a draft for its author, or a member already admitted
 * for whoever can propose a change. Anyone else who opens the address is told why they can't change
 * it, and is never shown the form.
 */
export async function EditDraftPage({
  memberId,
  title,
  description,
  section,
  proposable = false,
  framedChange = false,
  children,
}: EditDraftPageProps) {
  if (!UUID_PATTERN.test(memberId)) notFound();
  const [member, selected] = await Promise.all([
    load(getMember(memberId)),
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

  const proposes = proposable && member.value.admittedOn !== null;
  const header = (
    <PageHeader
      eyebrow={`Members · ${proposes ? 'Change' : 'Applications'} · ${member.value.displayName}`}
      title={title}
      description={proposes ? SECOND_PERSON : description}
    />
  );
  const proposal = proposes
    ? proposalBlock(member.value, permissionHolder(selected.profile))
    : null;
  const draft = proposes ? null : editBlockFor(member.value, selected.profile);
  const block = proposal ? PROPOSAL_BLOCKED[proposal] : draft && BLOCKED[draft];
  if (block !== null) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState {...block} />
        </Paper>
      </>
    );
  }

  const form = await children({
    member: member.value,
    profile: selected.profile,
    contextOrganisationId: selected.context.organization.id,
    proposes,
  });
  return (
    <>
      {header}
      {section === undefined || (proposes && framedChange) ? (
        form
      ) : (
        <SectionCard title={section}>{form}</SectionCard>
      )}
    </>
  );
}
