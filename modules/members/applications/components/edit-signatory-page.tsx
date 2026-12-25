import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { MemberReadProblem } from '../../record/components/member-read-problem';
import { getMemberSignatories } from '../../record/member-record-service';
import { signatoryName } from '../../record/signatories-rules';
import { isIndividual } from '../../register/member-rules';
import {
  noRoomForSignatory,
  signatoryDefaults,
  storedSignatoriesWire,
} from '../signatories-schema';
import { EditDraftPage } from './edit-draft-page';
import { MandateForm, SignatoryForm } from './signatory-form';

interface EditSignatoryPageProps {
  memberId: string;
  edits: 'new' | 'rule' | { signatoryId: string };
}

const titleOf = (edits: EditSignatoryPageProps['edits']) => {
  if (edits === 'rule') return 'Edit signing rule';
  return edits === 'new' ? 'Add signatory' : "Edit signatory's role";
};

/** The signing rule, a new signatory or a recorded one's role, each on a page of its own. */
export function EditSignatoryPage({ memberId, edits }: EditSignatoryPageProps) {
  return (
    <EditDraftPage memberId={memberId} title={titleOf(edits)} proposable>
      {async ({ member, contextOrganisationId, proposes }) => {
        // A person signs for themselves.
        if (isIndividual(member.memberType)) redirect(`/members/${memberId}`);
        const read = await load(getMemberSignatories(memberId));
        if (!read.ok) {
          return (
            <Paper>
              <MemberReadProblem problem={read.problem} />
            </Paper>
          );
        }
        const set = read.value;
        const form = {
          draft: { memberId, rowVersion: set.rowVersion, proposes },
          joint: member.memberType === 'JOINT',
          contextOrganisationId,
        };
        if (edits === 'rule') {
          return (
            <SectionCard title="Signing rule">
              <MandateForm
                key={set.rowVersion}
                {...form}
                defaults={{
                  mandateRule: set.mandateRule ?? '',
                  others: storedSignatoriesWire(set.signatories),
                }}
              />
            </SectionCard>
          );
        }
        if (edits === 'new') {
          const noRoom = noRoomForSignatory(set.signatories);
          return noRoom === null ? (
            <SectionCard title="Signatory">
              <SignatoryForm
                key={set.rowVersion}
                {...form}
                adding
                defaults={signatoryDefaults(set)}
              />
            </SectionCard>
          ) : (
            <Paper>
              <EmptyState title="Nobody can be added now" description={noRoom} />
            </Paper>
          );
        }
        const signatory = set.signatories.find((each) => each.memberId === edits.signatoryId);
        if (!signatory) redirect(`/members/${memberId}/signatories`);
        return (
          <SectionCard title={signatoryName(signatory)}>
            <SignatoryForm
              key={set.rowVersion}
              {...form}
              adding={false}
              defaults={signatoryDefaults(set, signatory)}
            />
          </SectionCard>
        );
      }}
    </EditDraftPage>
  );
}
