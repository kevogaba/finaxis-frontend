import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { humanizeEnum, StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import {
  languageName,
  marketName,
} from '@/modules/administration/regulatory-profile/profile-rules';
import { draftSections } from '@/modules/members/applications/application-rules';
import { DraftSections } from '@/modules/members/applications/components/draft-sections';
import { readDraftEditBlock } from '@/modules/members/applications/draft-access';
import type { MemberPerson } from '@/modules/members/record/member-record-contract';
import { getMember } from '@/modules/members/record/member-record-service';
import { memberTypeLabel } from '@/modules/members/register/member-rules';

interface MemberOverviewPageProps {
  params: Promise<{ memberId: string }>;
}

const word = (value: string | null) => (value === null ? '—' : humanizeEnum(value));

function personItems(person: MemberPerson): DescriptionItem[] {
  return [
    { label: 'First name', value: person.firstName },
    { label: 'Middle name', value: person.middleName ?? '—' },
    { label: 'Last name', value: person.lastName },
    {
      label: 'Date of birth',
      value: person.dateOfBirth ? formatBusinessDate(person.dateOfBirth, 'short') : '—',
    },
    { label: 'Place of birth', value: person.placeOfBirth ?? '—' },
    { label: 'Gender', value: word(person.gender) },
    { label: 'Marital status', value: word(person.maritalStatus) },
    { label: 'Nationality', value: person.nationality ? marketName(person.nationality) : '—' },
    { label: 'Occupation', value: person.occupation ?? '—' },
  ];
}

export default async function MemberOverviewPage({ params }: MemberOverviewPageProps) {
  const { memberId } = await params;
  const [member, branches, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    getBranchIndex(),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure

  const record = member.value;
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const at = (iso: string) => {
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  return (
    <PageStack>
      {record.status === 'DRAFT' && (
        <DraftSections
          sections={draftSections(record)}
          editable={(await readDraftEditBlock(record, holder)) === null}
        />
      )}
      <SectionCard title="Membership">
        <DescriptionList
          items={[
            { label: 'Member number', value: record.memberNumber ?? 'Not issued' },
            { label: 'Status', value: <StatusChip value={record.status} /> },
            { label: 'Type', value: memberTypeLabel(record.memberType) },
            {
              label: 'Home branch',
              value: branches.get(record.homeBranchId)?.name ?? shortId(record.homeBranchId),
            },
            { label: 'Preferred language', value: languageName(record.preferredLanguage) },
            { label: `Created (${timeZone})`, value: at(record.createdAt) },
            { label: `Updated (${timeZone})`, value: at(record.updatedAt) },
            { label: 'Member ID', value: <CopyIdButton value={record.id} label="Member ID" /> },
          ]}
        />
      </SectionCard>
      {record.person && (
        <SectionCard title="Personal details">
          <DescriptionList items={personItems(record.person)} />
        </SectionCard>
      )}
    </PageStack>
  );
}
