import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import UploadFileOutlined from '@mui/icons-material/UploadFileOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { ImportHeaderActions } from '@/modules/members/imports/components/import-header-actions';
import {
  FindingsTable,
  ImportStatusChip,
} from '@/modules/members/imports/components/import-tables';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import { IMPORTS_PATH } from '@/modules/members/imports/import-query';
import { MAX_FINDINGS } from '@/modules/members/imports/import-report';
import {
  decisionNote,
  importActs,
  importNote,
  isWorking,
  seesImports,
} from '@/modules/members/imports/import-rules';
import {
  getImport,
  getImportReport,
  readImportSwitch,
} from '@/modules/members/imports/import-service';
import { FileDownload } from '@/modules/members/record/components/file-download';

export const metadata: Metadata = { title: 'Member import' };

const EYEBROW = 'Members · Import';
const count = (value: number) => value.toLocaleString('en');

/** One file of members: where it is, what it holds and what the check found. */
export default async function MemberImportPage({
  params,
}: {
  params: Promise<{ importId: string }>;
}) {
  const { importId } = await params;
  if (!UUID_PATTERN.test(importId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const userId = selected.profile.user_id;
  const sees = seesImports(holder);
  const [read, timeZone] = await Promise.all([
    sees ? load(getImport(importId)) : null,
    getOrganisationTimeZone(),
  ]);
  if (!read?.ok) {
    if (read?.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Member import" />
        <Paper>{read === null ? <ForbiddenState /> : <ErrorState problem={read.problem} />}</Paper>
      </>
    );
  }
  const batch = read.value;
  const checked = batch.status !== 'VALIDATING';
  const [report, person, secondPerson] = await Promise.all([
    checked ? load(getImportReport(importId)) : null,
    readPeople([batch.proposedBy, batch.decidedBy], selected.profile),
    readImportSwitch(batch, userId, holder),
  ]);
  const on = (iso: string) => {
    const { date, time } = formatInstant(iso, timeZone);
    return `${date} · ${time}`;
  };
  const note = importNote(batch);
  const acts = importActs(batch, userId, holder, secondPerson);
  const { errors, warnings } = report?.ok ? report.value : { errors: [], warnings: [] };
  return (
    <>
      <RecordHero
        back={{ href: IMPORTS_PATH, label: 'Back to imports' }}
        avatar={{ kind: 'icon', icon: <UploadFileOutlined /> }}
        eyebrow={EYEBROW}
        title={`Import of ${formatInstant(batch.proposedAt, timeZone).date}`}
        subtitle={`Uploaded by ${person(batch.proposedBy)}`}
        status={<ImportStatusChip status={batch.status} />}
        note={decisionNote(batch, userId, holder, secondPerson)}
        actions={
          acts.length > 0 ? (
            <ImportHeaderActions
              batch={{
                id: batch.id,
                rowVersion: batch.rowVersion,
                memberCount: batch.memberCount,
                flaggedCount: batch.flaggedCount,
              }}
              acts={acts}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
      />
      <PageStack>
        <Alert severity={note.severity} role="status">
          {note.text}
        </Alert>
        {isWorking(batch.status) && <KeepCurrent />}
        <SectionCard title="Import">
          <DescriptionList
            items={[
              { label: `Uploaded (${timeZone})`, value: on(batch.proposedAt) },
              ...(checked
                ? [
                    { label: 'Members in the file', value: count(batch.memberCount) },
                    { label: 'Lines in the file', value: count(batch.rowCount) },
                    { label: 'Errors', value: count(batch.errorCount) },
                    { label: 'Warnings', value: count(batch.warningCount) },
                    { label: 'Members who need a KYC review', value: count(batch.flaggedCount) },
                    {
                      label: 'Highest member number in the file',
                      value:
                        batch.highestLegacyNumber === null
                          ? '—'
                          : String(batch.highestLegacyNumber),
                    },
                    {
                      label: 'Next number a new member gets now',
                      value: String(batch.nextMemberNumber),
                    },
                  ]
                : []),
              ...(batch.decidedBy && batch.decidedAt
                ? [
                    {
                      label: batch.status === 'WITHDRAWN' ? 'Withdrawn by' : 'Decided by',
                      value: `${person(batch.decidedBy)}, ${on(batch.decidedAt)}`,
                    },
                  ]
                : []),
              ...(batch.decisionReason
                ? [{ label: 'Why it was rejected', value: batch.decisionReason }]
                : []),
              ...(batch.appliedAt ? [{ label: 'Members added', value: on(batch.appliedAt) }] : []),
            ]}
          />
        </SectionCard>
        {report && !report.ok && (
          <SectionCard title="What the check found">
            <ErrorState problem={report.problem} />
          </SectionCard>
        )}
        {report?.ok && (
          <SectionCard
            title="What the check found"
            description={
              batch.errorCount + batch.warningCount > MAX_FINDINGS
                ? `The first ${count(MAX_FINDINGS)} are listed, the errors first.`
                : undefined
            }
            actions={
              errors.length + warnings.length > 0 && (
                <FileDownload
                  path={`/api/tenant/member-imports/${batch.id}/report`}
                  name="the report"
                  fileName={`member-import-${batch.id}`}
                  refusals={{ forbidden: "Your role doesn't let you have the report." }}
                />
              )
            }
          >
            {errors.length + warnings.length === 0 && (
              <EmptyState title="Nothing was found" description="No errors and no warnings." />
            )}
          </SectionCard>
        )}
        {errors.length > 0 && (
          <SectionCard title="Errors" description="Each has to be corrected in the file.">
            <FindingsTable label="Errors" findings={errors} />
          </SectionCard>
        )}
        {warnings.length > 0 && (
          <SectionCard
            title="Warnings"
            description="These members can be added. Each then needs a KYC review."
          >
            <FindingsTable label="Warnings" findings={warnings} />
          </SectionCard>
        )}
      </PageStack>
    </>
  );
}
