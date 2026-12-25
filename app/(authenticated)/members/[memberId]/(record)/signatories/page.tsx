import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { SignatoryActions } from '@/modules/members/applications/components/signatory-actions';
import { readDraftEditBlock } from '@/modules/members/applications/draft-access';
import { noRoomForSignatory } from '@/modules/members/applications/signatories-schema';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { SignatoriesTable } from '@/modules/members/record/components/signatories-table';
import { getMember, getMemberSignatories } from '@/modules/members/record/member-record-service';
import {
  mandateLabel,
  mandateShortfall,
  signatoryName,
} from '@/modules/members/record/signatories-rules';
import { isIndividual } from '@/modules/members/register/member-rules';

export default async function MemberSignatoriesPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  const [member, read, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberSignatories(memberId)),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure
  if (isIndividual(member.value.memberType)) redirect(`/members/${memberId}`);
  if (!read.ok) {
    return (
      <Paper>
        <MemberReadProblem problem={read.problem} />
      </Paper>
    );
  }
  const set = read.value;
  const resolved = selected.kind === 'resolved' ? selected : null;
  const editable =
    (await readDraftEditBlock(member.value, permissionHolder(resolved?.profile))) === null;
  const noRoom = editable ? noRoomForSignatory(set.signatories) : null;
  const shortfall = set.signatories.length > 0 ? mandateShortfall(set) : null;
  const base = `/members/${memberId}/edit/signatories`;
  const link = (path: string, label: string) => (
    <Button component={NextLink} href={`${base}/${path}`} variant="outlined" sx={{ minHeight: 44 }}>
      {label}
    </Button>
  );
  return (
    <PageStack>
      {shortfall !== null && (
        <Alert severity="info" role="note">
          {shortfall}
        </Alert>
      )}
      {noRoom !== null && (
        <Alert severity="info" role="note">
          {noRoom}
        </Alert>
      )}
      <SectionCard title="Signing rule" actions={editable && link('rule', 'Edit signing rule')}>
        <DescriptionList
          items={[
            { label: 'Who has to sign', value: mandateLabel(set.mandateRule) },
            {
              label: 'Fewest signatories needed',
              value: set.required === null ? '—' : String(set.required),
            },
            { label: 'Can sign now', value: String(set.counted) },
          ]}
        />
      </SectionCard>
      <SectionCard
        title="Signatories"
        actions={editable && noRoom === null && link('new', 'Add signatory')}
      >
        {set.signatories.length === 0 ? (
          <EmptyState
            title="Nobody signs yet"
            description="The people who act in the name of this member."
          />
        ) : (
          <SignatoriesTable
            signatories={set.signatories}
            rowActions={
              editable
                ? (signatory) => (
                    <SignatoryActions
                      draft={{ memberId, rowVersion: set.rowVersion }}
                      signatoryId={signatory.memberId}
                      name={
                        signatory.displayName ?? `${signatoryName(signatory)}, ${signatory.role}`
                      }
                      contextOrganisationId={resolved?.context.organization.id}
                    />
                  )
                : undefined
            }
          />
        )}
      </SectionCard>
    </PageStack>
  );
}
