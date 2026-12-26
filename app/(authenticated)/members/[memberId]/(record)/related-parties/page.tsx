import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { PageStack } from '@/components/data-display/page-stack';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { RelatedPartyActions } from '@/modules/members/applications/components/related-party-actions';
import { editingFor } from '@/modules/members/applications/draft-access';
import {
  isKnownKind,
  KIND_WORDS,
  noRoomFor,
} from '@/modules/members/applications/related-parties-schema';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { RelatedPartiesSections } from '@/modules/members/record/components/related-parties-section';
import { getMember, getMemberRelatedParties } from '@/modules/members/record/member-record-service';

interface MemberRelatedPartiesPageProps {
  params: Promise<{ memberId: string }>;
}

export default async function MemberRelatedPartiesPage({ params }: MemberRelatedPartiesPageProps) {
  const { memberId } = await params;
  const [member, set, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberRelatedParties(memberId)),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (!set.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={set.problem} />
      </Paper>
    );
  }
  const { masked, parties, rowVersion } = set.value;
  const resolved = selected.kind === 'resolved' ? selected : null;
  const editing = editingFor(member.value, resolved?.profile);
  const editable = editing !== null;
  const sharesToo = editing?.proposes === true;
  // Either is said once: twenty people, or shares that leave nothing for another nominee.
  const noRoom = editable ? noRoomFor('NOMINEE', parties, sharesToo) : null;
  const base = `/members/${memberId}/edit/related-parties`;
  return (
    <PageStack>
      {masked && parties.length > 0 && (
        <Alert severity="info" role="note">
          Only part of each contact and identification number is shown.
        </Alert>
      )}
      {noRoom !== null && (
        <Alert severity="info" role="note">
          {noRoom}
        </Alert>
      )}
      <RelatedPartiesSections
        parties={parties}
        cardAction={(kind) =>
          editable &&
          isKnownKind(kind) &&
          noRoomFor(kind, parties, sharesToo) === null && (
            <Button
              component={NextLink}
              href={`${base}/${KIND_WORDS[kind].path}/new`}
              variant="outlined"
              sx={{ minHeight: 44 }}
            >
              Add {KIND_WORDS[kind].one}
            </Button>
          )
        }
        rowActions={
          editable
            ? ({ id, kind, fullName }) =>
                isKnownKind(kind) && (
                  <RelatedPartyActions
                    draft={{ memberId, rowVersion, ...editing }}
                    partyId={id}
                    name={fullName}
                    href={`${base}/${KIND_WORDS[kind].path}/${id}`}
                    nominee={kind === 'NOMINEE'}
                    contextOrganisationId={resolved?.context.organization.id}
                  />
                )
            : undefined
        }
      />
    </PageStack>
  );
}
