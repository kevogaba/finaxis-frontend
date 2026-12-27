import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import { canVerify, isOwnApplication, verifiesImported } from '@/modules/members/applications/acts';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { editingFor } from '@/modules/members/applications/draft-access';
import { identifierTypesFor } from '@/modules/members/applications/identity-schema';
import { identifierPath } from '@/modules/members/changes/change-query';
import { needsCheck } from '@/modules/members/verification/verification-rules';
import { IdentifiersTable } from '@/modules/members/record/components/identifiers-table';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { identifierTypeLabel } from '@/modules/members/record/member-record-rules';
import { getMember, getMemberIdentifiers } from '@/modules/members/record/member-record-service';

interface MemberIdentityPageProps {
  params: Promise<{ memberId: string }>;
}

export default async function MemberIdentityPage({ params }: MemberIdentityPageProps) {
  const { memberId } = await params;
  const [member, set, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberIdentifiers(memberId)),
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

  const { identifiers, masked } = set.value;
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const changes = editingFor(member.value, profile)?.proposes === true;
  const base = `/members/${memberId}/edit/identity`;
  const addable =
    changes &&
    identifierTypesFor(member.value.memberType).some(
      (type) => !identifiers.some((held) => held.type === type),
    );
  const holder = permissionHolder(profile);
  const open = identifiers.some(needsCheck);
  const imported = open && verifiesImported(member.value, holder);
  // Whoever uploaded the import is who the platform says created the member.
  const ownImport = imported && isSameUser(member.value.createdBy, profile?.user_id);
  const ownBlocked =
    ownImport && (await switchForOwn(true, 'member_import_verification', holder)) === 'on';
  const verification = await switchForOwn(
    member.value.status === 'SUBMITTED' && isOwnApplication(member.value, profile?.user_id),
    'identity_verification',
    holder,
  );
  const checks =
    canVerify(member.value, profile?.user_id, holder, { verification, applications: 'on' }) ||
    (imported && !ownBlocked);
  const failed =
    checks && !imported && identifiers.some(({ verificationStatus: found }) => found === 'FAILED');
  const description = [
    masked && identifiers.length > 0 ? 'Only part of each value is shown.' : null,
    checks && open
      ? imported
        ? 'This member was imported, so check each number against its document.'
        : 'Check each number against its document, then complete the checks.'
      : null,
    ownBlocked ? 'You imported this member, so somebody else has to check their numbers.' : null,
    failed
      ? 'An application with a number that isn’t verified can’t go on: somebody who decides on applications can send it back to be corrected.'
      : null,
  ].filter(Boolean);
  return (
    <SectionCard
      title="Identity and contacts"
      description={description.length > 0 ? description.join(' ') : undefined}
      actions={
        addable && (
          <Button
            component={NextLink}
            href={`${base}/new`}
            variant="outlined"
            sx={{ minHeight: 44 }}
          >
            Add number or contact
          </Button>
        )
      }
    >
      {identifiers.length === 0 ? (
        <EmptyState title="No identity number or contact recorded" />
      ) : (
        <IdentifiersTable
          identifiers={identifiers}
          rowActions={
            changes
              ? ({ type }) => {
                  const href = `${base}/${identifierPath(type)}`;
                  const name = identifierTypeLabel(type);
                  return (
                    <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                      <Button
                        size="small"
                        variant="outlined"
                        component={NextLink}
                        href={href}
                        aria-label={`Change ${name}`}
                      >
                        Change
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        component={NextLink}
                        href={`${href}/remove`}
                        aria-label={`Remove ${name}`}
                      >
                        Remove
                      </Button>
                    </Box>
                  );
                }
              : undefined
          }
          // A draft was never checked, unless it was sent back: History says so. An import wasn't either.
          checksUnder={
            checks ||
            member.value.submittedAt ||
            identifiers.some(({ verificationStatus }) => verificationStatus !== 'UNVERIFIED')
              ? `/members/${memberId}/identity`
              : undefined
          }
          check={
            checks
              ? {
                  memberId,
                  rowVersion: member.value.rowVersion,
                  contextOrganisationId:
                    selected.kind === 'resolved' ? selected.context.organization.id : undefined,
                }
              : undefined
          }
        />
      )}
    </SectionCard>
  );
}
