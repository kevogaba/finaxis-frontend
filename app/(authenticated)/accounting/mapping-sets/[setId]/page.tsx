import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AltRouteOutlined from '@mui/icons-material/AltRouteOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { requesterLabel } from '@/modules/accounting/fiscal/components/request-people';
import { unmappedRoleLabels } from '@/modules/accounting/mapping-sets/account-roles';
import { MappedAccountsTable } from '@/modules/accounting/mapping-sets/components/mapped-accounts-table';
import {
  MappingSetActions,
  type MappingSetActionView,
} from '@/modules/accounting/mapping-sets/components/mapping-set-actions';
import { MappingSetStatusChip } from '@/modules/accounting/mapping-sets/components/mapping-set-status-chip';
import type { MappingSet } from '@/modules/accounting/mapping-sets/mapping-contract';
import {
  canProposeMappingSet,
  canReadMappingSets,
  isMappingSetNotFound,
  mappingSetActionState,
  type MappingSetAction,
} from '@/modules/accounting/mapping-sets/mapping-rules';
import {
  getMappingSet,
  listMappings,
  mappedAccounts,
} from '@/modules/accounting/mapping-sets/mapping-service';

export const metadata: Metadata = { title: 'Mapping set' };

const EYEBROW = 'Accounting · Account mapping set';
const ACTIONS: readonly MappingSetAction[] = [
  'edit',
  'submit',
  'approve',
  'return',
  'cancel',
  'retire',
];
const UNREAD = "We couldn't read this set's accounts, so it can't be approved. Refresh the page.";

interface MappingSetPageProps {
  params: Promise<{ setId: string }>;
}

/** What the status means for the reader, in one sentence. */
function statusNote(set: MappingSet): string | null {
  switch (set.status) {
    case 'DRAFT':
      return "Posting rules can't use this set until someone else approves it.";
    case 'PENDING_APPROVAL':
      return "This set is waiting for approval. It can't be changed unless an approver returns it.";
    case 'APPROVED':
      return "Posting rules can use this set. It can't be changed: to correct it, copy it to a new set with a new code, have that approved, then retire this one.";
    case 'RETIRED':
      return 'This set is retired, so nothing new can post through it. Journals already posted keep their accounts.';
    default:
      return null;
  }
}

/** The mapping set record: its status and actions, the account for each role, and who did what. */
export default async function MappingSetPage({ params }: MappingSetPageProps) {
  const { setId } = await params;
  if (!UUID_PATTERN.test(setId)) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canReadMappingSets(holder)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Mapping set" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [read, mappings, timeZone] = await Promise.all([
    load(getMappingSet(setId)),
    load(listMappings(setId)),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) {
    if (isMappingSetNotFound(read.problem.code)) notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Mapping set" />
        <Paper>
          <ErrorState problem={read.problem} />
        </Paper>
      </>
    );
  }

  const set = read.value;
  const callerId = resolved?.profile.user_id ?? null;
  const readsChart = holdsAccountingCode(holder, 'gl_account.view');
  const accounts =
    readsChart && mappings.ok
      ? await mappedAccounts(mappings.value.map((mapping) => mapping.accountId))
      : new Map<string, never>();
  const actions = ACTIONS.flatMap((action): MappingSetActionView[] => {
    const state = mappingSetActionState(holder, set, action, callerId);
    if (state === null) return [];
    // Never approve blind: the approver has to see which account each role gets.
    if (action === 'approve' && !mappings.ok) return [{ action, allowed: false, reason: UNREAD }];
    return [{ action, ...state }];
  });
  const by = (person: string | null, at: string | null) => {
    if (person === null || at === null) return '—';
    const when = formatInstant(at, timeZone);
    return `${requesterLabel(person, callerId)}, ${when.date} ${when.time}`;
  };
  const details: DescriptionItem[] = [
    { label: 'Code', value: set.code },
    { label: 'Name', value: set.name },
    { label: 'Description', value: set.description ?? '—' },
    { label: 'Status', value: <MappingSetStatusChip status={set.status} /> },
    { label: 'Created by', value: requesterLabel(set.createdBy, callerId) },
    { label: 'Submitted by', value: by(set.submittedBy, set.submittedAt) },
    { label: 'Approved by', value: by(set.decidedBy, set.decidedAt) },
    { label: 'Retired by', value: by(set.retiredBy, set.retiredAt) },
    { label: 'Set ID', value: <CopyIdButton value={set.id} label="Set ID" /> },
  ];
  const note = statusNote(set);

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/mapping-sets', label: 'Back to account mapping sets' }}
        avatar={{ kind: 'icon', icon: <AltRouteOutlined /> }}
        eyebrow={EYEBROW}
        title={set.name}
        subtitle={set.code}
        status={<MappingSetStatusChip status={set.status} />}
        actions={
          <MappingSetActions
            setId={set.id}
            code={set.code}
            rowVersion={set.rowVersion}
            actions={actions}
            missingRoles={
              mappings.ok ? unmappedRoleLabels(mappings.value.map((mapping) => mapping.role)) : []
            }
            mayCopy={canProposeMappingSet(holder)}
            contextOrganisationId={resolved?.context.organization.id}
          />
        }
      />
      <Box sx={{ display: 'grid', gap: 3, mt: 3 }}>
        {note && <Alert severity="info">{note}</Alert>}
        {set.statusReason && (
          <Alert severity={set.status === 'DRAFT' ? 'warning' : 'info'}>
            {set.status === 'DRAFT' ? 'Returned to draft' : 'Reason'}: {set.statusReason}
          </Alert>
        )}
        <SectionCard
          title="Accounts by role"
          description="A posting that needs a role with no account is refused."
        >
          {mappings.ok ? (
            <MappedAccountsTable
              mappings={mappings.value}
              accounts={accounts}
              linkAccounts={readsChart}
            />
          ) : (
            <ErrorState problem={mappings.problem} />
          )}
        </SectionCard>
        <SectionCard title="Details">
          <DescriptionList items={details} />
        </SectionCard>
      </Box>
    </>
  );
}
