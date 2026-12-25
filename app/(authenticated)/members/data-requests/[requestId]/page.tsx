import Box from '@mui/material/Box';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import PrivacyTipOutlined from '@mui/icons-material/PrivacyTipOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { RequestActionsBar } from '@/modules/members/data-requests/components/request-actions-bar';
import { RequestProblem } from '@/modules/members/data-requests/components/request-problem';
import {
  MemberReference,
  RequestStatus,
} from '@/modules/members/data-requests/components/request-tables';
import {
  DATA_REQUESTS_PATH,
  kindLabel,
  managesDataRequests,
  nextStep,
  outcomeLabel,
  requestActions,
} from '@/modules/members/data-requests/request-rules';
import { getDataRequest, readMembers } from '@/modules/members/data-requests/request-service';
import { DATA_REQUEST_VIEW } from '@/modules/members/members-permissions';
import { FileDownload } from '@/modules/members/record/components/file-download';

export const metadata: Metadata = { title: 'Data request' };

const EYEBROW = 'Members · Data request';

export default async function DataRequestPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  if (!UUID_PATTERN.test(requestId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const views = canTenantWide(holder, DATA_REQUEST_VIEW);
  const [read, timeZone] = await Promise.all([
    views ? load(getDataRequest(requestId)) : null,
    getOrganisationTimeZone(),
  ]);
  if (!read?.ok) {
    if (read?.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Data request" />
        <Paper>
          {read === null || read.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <RequestProblem problem={read.problem} />
          )}
        </Paper>
      </>
    );
  }

  const request = read.value;
  const callerId = selected.profile.user_id;
  const [members, names] = await Promise.all([
    readMembers([request.memberId], holder),
    resolveUserNames(
      [request.recordedBy, request.completedBy].filter(
        (id): id is string => id !== null && id !== callerId,
      ),
    ),
  ]);
  const person = (id: string) =>
    id === callerId ? 'You' : (names.get(id) ?? `User ${shortId(id)}`);
  const { actions, note } = requestActions(request, callerId, holder);
  const title = kindLabel(request.kind);
  const ended = request.completedAt ? formatInstant(request.completedAt, timeZone) : null;
  const { subject } = request;
  const open = request.status === 'OPEN';
  return (
    <>
      <RecordHero
        back={{ href: DATA_REQUESTS_PATH, label: 'Back to data requests' }}
        avatar={{ kind: 'icon', icon: <PrivacyTipOutlined /> }}
        eyebrow={EYEBROW}
        title={title}
        subtitle={request.dueOn ? `Due ${formatBusinessDate(request.dueOn, 'short')}` : undefined}
        status={<RequestStatus status={request.status} overdue={request.overdue} />}
        actions={
          actions.length > 0 ? (
            <RequestActionsBar
              requestId={request.id}
              title={title}
              actions={actions}
              subject={subject}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note ?? undefined}
      />
      <PageStack>
        <SectionCard title="Request" description={open ? nextStep(request.kind) : undefined}>
          <DescriptionList
            items={[
              {
                label: 'Member',
                value:
                  subject && !members.has(request.memberId) ? (
                    [subject.displayName, subject.memberNumber].filter(Boolean).join(' · ')
                  ) : (
                    <MemberReference id={request.memberId} members={members} />
                  ),
              },
              { label: 'Received', value: formatBusinessDate(request.receivedOn, 'short') },
              {
                label: 'Due',
                value: request.dueOn ? formatBusinessDate(request.dueOn, 'short') : 'No date',
              },
              { label: 'Recorded by', value: person(request.recordedBy) },
              ...(request.outcome
                ? [{ label: 'How it ended', value: outcomeLabel(request.outcome) }]
                : []),
              ...(request.refusalReason
                ? [{ label: 'Reason for refusing', value: request.refusalReason }]
                : []),
              ...(request.completedBy
                ? [{ label: 'Answered by', value: person(request.completedBy) }]
                : []),
              ...(ended
                ? [{ label: `Answered (${timeZone})`, value: `${ended.date} · ${ended.time}` }]
                : []),
            ]}
          />
        </SectionCard>
        {open && request.kind === 'ACCESS' && managesDataRequests(holder) && (
          <SectionCard
            title="What is held"
            description="One file with everything held about the member, their identity numbers in full. Documents are not in it. Each download is recorded."
          >
            <Box sx={{ px: 4, py: 3 }}>
              <FileDownload
                path={`/api/tenant/data-requests/${request.id}/export`}
                name="everything held about the member"
                fileName={`data-export-${request.id}`}
                refusals={{
                  forbidden: "You don't have access to this file.",
                  'data_subject_request.not_open':
                    'This request was answered in the meantime. Reload the page.',
                  'member.erased': "This person's details were erased, so nothing is left to give.",
                }}
              />
            </Box>
          </SectionCard>
        )}
      </PageStack>
    </>
  );
}
