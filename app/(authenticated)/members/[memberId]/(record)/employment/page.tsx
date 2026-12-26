import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { NEEDS_EMPLOYERS } from '@/modules/members/applications/components/edit-employment-page';
import { EmploymentActions } from '@/modules/members/applications/components/employment-actions';
import { editingFor } from '@/modules/members/applications/draft-access';
import { noRoomForEmployment } from '@/modules/members/applications/employment-schema';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import { EmploymentsTable } from '@/modules/members/record/components/employments-table';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import { getMember, getMemberEmployments } from '@/modules/members/record/member-record-service';

interface MemberEmploymentPageProps {
  params: Promise<{ memberId: string }>;
}

export default async function MemberEmploymentPage({ params }: MemberEmploymentPageProps) {
  const { memberId } = await params;
  const [member, set, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getMemberEmployments(memberId)),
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
  const { employments, masked, rowVersion } = set.value;
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const seesEmployers = canAnywhere(holder, EMPLOYER_VIEW);
  const editing =
    member.value.memberType === 'INDIVIDUAL' ? editingFor(member.value, resolved?.profile) : null;
  const editable = editing !== null;
  const blocked = editable
    ? (noRoomForEmployment(employments) ?? (seesEmployers ? null : NEEDS_EMPLOYERS))
    : null;
  const base = `/members/${memberId}/edit/employment`;
  const twice = (employerId: string) =>
    employments.filter((other) => other.employerId === employerId).length > 1;
  return (
    <PageStack>
      {masked && employments.some(({ payrollNumber }) => payrollNumber !== null) && (
        <Alert severity="info" role="note">
          Only part of each payroll number is shown.
        </Alert>
      )}
      {blocked !== null && (
        <Alert severity="info" role="note">
          {blocked}
        </Alert>
      )}
      <SectionCard
        title="Employment"
        actions={
          editable &&
          blocked === null && (
            <Button
              component={NextLink}
              href={`${base}/new`}
              variant="outlined"
              sx={{ minHeight: 44 }}
            >
              Add employment
            </Button>
          )
        }
      >
        {employments.length === 0 ? (
          <EmptyState title="No employment recorded" description="Where the member works." />
        ) : (
          <EmploymentsTable
            employments={employments}
            linked={seesEmployers}
            rowActions={
              editable
                ? ({ id, employerId, employerName, fromDate }) => (
                    <EmploymentActions
                      draft={{ memberId, rowVersion, ...editing }}
                      employmentId={id}
                      name={
                        twice(employerId)
                          ? `${employerName} from ${formatBusinessDate(fromDate, 'short')}`
                          : employerName
                      }
                      href={`${base}/${id}`}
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
