import Button from '@mui/material/Button';
import { StandingCard } from '@/modules/members/kyc/components/standing-card';
import { getGuarantorEligibility, getStanding } from '@/modules/members/kyc/kyc-service';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllAtBranch, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { humanizeEnum, StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import {
  languageName,
  marketName,
} from '@/modules/administration/regulatory-profile/profile-rules';
import { EntranceFee } from '@/modules/members/admission/components/entrance-fee';
import { getAdmissionFee } from '@/modules/members/admission/fee-service';
import { reasonLabel } from '@/modules/members/applications/acts';
import { DraftSections } from '@/modules/members/applications/components/draft-sections';
import {
  editBlockFor,
  editingFor,
  readDraftProgress,
} from '@/modules/members/applications/draft-access';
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
  const [member, fee, timeZone, selected] = await Promise.all([
    load(getMember(memberId)), // cached: the layout's read
    load(getAdmissionFee(memberId)),
    getOrganisationTimeZone(),
    getCurrentContextProfile(),
  ]);
  if (!member.ok) return null; // the layout renders the failure

  const record = member.value;
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  // A draft is edited from its own list of sections, above.
  const proposes = editingFor(record, profile)?.proposes === true;
  const editLink = (section: string, label: string) => (
    <Button
      component={NextLink}
      href={`/members/${memberId}/edit/${section}`}
      variant="outlined"
      sx={{ minHeight: 44 }}
    >
      {label}
    </Button>
  );
  const at = (iso: string) => {
    const when = formatInstant(iso, timeZone);
    return `${when.date} · ${when.time}`;
  };
  const [standing, guarantor] =
    record.admittedOn === null
      ? [null, null]
      : await Promise.all([load(getStanding(memberId)), load(getGuarantorEligibility(memberId))]);
  return (
    <PageStack>
      {record.status === 'DRAFT' && (
        <DraftSections
          {...await readDraftProgress(record, profile)}
          editable={editBlockFor(record, profile) === null}
        />
      )}
      {standing && <StandingCard standing={standing} guarantor={guarantor} />}
      <SectionCard
        title="Membership"
        actions={
          proposes &&
          editLink('name', record.person ? 'Edit name and membership' : 'Edit membership')
        }
      >
        <DescriptionList
          items={[
            { label: 'Member number', value: record.memberNumber ?? 'Not issued' },
            { label: 'Status', value: <StatusChip value={record.status} /> },
            ...(record.statusReason
              ? [{ label: reasonLabel(record.status), value: record.statusReason }]
              : []),
            { label: 'Type', value: memberTypeLabel(record.memberType) },
            { label: 'Home branch', value: record.homeBranchName },
            { label: 'Preferred language', value: languageName(record.preferredLanguage) },
            ...(record.admittedOn
              ? [{ label: 'Admitted', value: formatBusinessDate(record.admittedOn, 'short') }]
              : []),
            {
              label: 'Entrance fee',
              value: fee.ok ? (
                <EntranceFee
                  fee={fee.value}
                  opensJournal={canAllAtBranch(
                    permissionHolder(profile),
                    ['journal.view'],
                    record.homeBranchId,
                  )}
                />
              ) : (
                "Couldn't be read. Reload the page to try again."
              ),
            },
            { label: `Created (${timeZone})`, value: at(record.createdAt) },
            { label: `Updated (${timeZone})`, value: at(record.updatedAt) },
            { label: 'Member ID', value: <CopyIdButton value={record.id} label="Member ID" /> },
          ]}
        />
      </SectionCard>
      {record.person && (
        <SectionCard
          title="Personal details"
          actions={proposes && editLink('personal', 'Edit personal details')}
        >
          <DescriptionList items={personItems(record.person)} />
        </SectionCard>
      )}
    </PageStack>
  );
}
