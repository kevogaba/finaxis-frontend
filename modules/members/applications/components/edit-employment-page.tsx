import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { EmploymentChangeForm } from '../../changes/components/employment-change-form';
import { keptEmployments } from '../../changes/kept';
import { activeEmployerOptions } from '../../employers/employer-service';
import { EMPLOYER_VIEW } from '../../members-permissions';
import { MemberReadProblem } from '../../record/components/member-read-problem';
import { getMemberEmployments } from '../../record/member-record-service';
import { employmentDefaults, noRoomForEmployment } from '../employment-schema';
import { EditDraftPage } from './edit-draft-page';
import { EmploymentForm } from './employment-form';

export const NEEDS_EMPLOYERS =
  "Adding an employment needs the list of employers, which your role doesn't include. Ask your administrator for it.";

interface EditEmploymentPageProps {
  memberId: string;
  /** The employment to edit; a new one without it. */
  employmentId?: string;
  /** Takes it off a member's record. */
  remove?: boolean;
}

/** One employment on a page of its own. */
export function EditEmploymentPage({
  memberId,
  employmentId,
  remove = false,
}: EditEmploymentPageProps) {
  return (
    <EditDraftPage
      memberId={memberId}
      title={remove ? 'Remove employment' : employmentId ? 'Edit employment' : 'Add employment'}
      proposable
    >
      {async ({ member, profile, contextOrganisationId, proposes }) => {
        const tab = `/members/${memberId}/employment`;
        if (remove && !proposes) redirect(tab); // a draft's is asked on the tab
        const alone = (content: ReactNode) => <Paper>{content}</Paper>;
        if (member.memberType !== 'INDIVIDUAL') redirect(`/members/${memberId}`);
        const set = await load(getMemberEmployments(memberId));
        if (!set.ok) return alone(<MemberReadProblem problem={set.problem} />);
        const { employments, rowVersion } = set.value;
        const form = { draft: { memberId, rowVersion }, contextOrganisationId };
        const change = {
          ...form,
          entryId: employmentId,
          kept: keptEmployments(employments, employmentId),
        };

        if (employmentId) {
          const employment = employments.find(({ id }) => id === employmentId);
          // Every change gives an employment a new id: an address from before it leads to the tab.
          if (!employment) redirect(tab);
          if (proposes) {
            return (
              <EmploymentChangeForm
                key={rowVersion}
                {...change}
                defaults={employmentDefaults([], employment)}
                mask={employment.payrollNumber}
                removes={remove}
              />
            );
          }
          return (
            <SectionCard
              title={employment.employerName}
              description="To name another employer, remove this employment and add that one."
            >
              <EmploymentForm
                key={rowVersion}
                {...form}
                defaults={employmentDefaults(employments, employment)}
              />
            </SectionCard>
          );
        }

        const noRoom = noRoomForEmployment(employments);
        if (noRoom !== null) {
          return alone(<EmptyState title="No employment can be added now" description={noRoom} />);
        }
        if (!canAnywhere(permissionHolder(profile), EMPLOYER_VIEW)) {
          return alone(
            <ForbiddenState title="You can't add an employment" description={NEEDS_EMPLOYERS} />,
          );
        }
        const choices = await load(activeEmployerOptions());
        if (!choices.ok) return alone(<ErrorState problem={choices.problem} />);
        if (choices.value.options.length === 0) {
          return alone(
            <EmptyState
              title="No active employers"
              description="An employer has to be registered and approved before a member can be linked to it."
            />,
          );
        }
        if (proposes) {
          return (
            <EmploymentChangeForm
              key={rowVersion}
              {...change}
              defaults={employmentDefaults([])}
              choices={choices.value}
            />
          );
        }
        return (
          <SectionCard title="Employment">
            <EmploymentForm
              key={rowVersion}
              {...form}
              defaults={employmentDefaults(employments)}
              choices={choices.value}
            />
          </SectionCard>
        );
      }}
    </EditDraftPage>
  );
}
