import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { AdoptionStatusChip } from '@/modules/accounting/chart-templates/components/adoption-status-chip';
import { TemplateAccountsSection } from '@/modules/accounting/chart-templates/components/template-accounts-section';
import { AdoptionActions } from '@/modules/accounting/chart-templates/components/template-actions-bar';
import {
  adoptionNextSteps,
  adoptionPath,
  canReadTemplates,
  isAdoptionNotFound,
  parseTemplateAccountsQuery,
  templateName,
  TEMPLATES_PATH,
} from '@/modules/accounting/chart-templates/template-rules';
import {
  getAdoption,
  listOfferedTemplates,
  listTemplateAccounts,
} from '@/modules/accounting/chart-templates/template-service';
import { personLabel } from '@/modules/accounting/exchange-rates/rate-rules';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';

export const metadata: Metadata = { title: 'Chart template request' };

const EYEBROW = 'Accounting · Chart template request';
const UNREAD = "This template's accounts couldn't be shown, so the request can't be approved here.";
const DECIDED_BY: Partial<Record<string, string>> = {
  APPROVED: 'Approved by',
  REJECTED: 'Rejected by',
  WITHDRAWN: 'Withdrawn by',
};

interface AdoptionPageProps {
  params: Promise<{ adoptionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One request to adopt a template: who asked, what it would create, and the decision. */
export default async function AdoptionPage({ params, searchParams }: AdoptionPageProps) {
  const { adoptionId } = await params;
  if (!UUID_PATTERN.test(adoptionId)) notFound();
  const search = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const plainHeader = <PageHeader eyebrow={EYEBROW} title="Chart template request" />;
  if (profile === undefined || !canReadTemplates(holder)) {
    return (
      <>
        {plainHeader}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [read, offered, timeZone] = await Promise.all([
    load(getAdoption(adoptionId)),
    load(listOfferedTemplates()),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) {
    if (isAdoptionNotFound(read.problem.code)) notFound();
    return (
      <>
        {plainHeader}
        <Paper>
          <ErrorState problem={read.problem} />
        </Paper>
      </>
    );
  }

  const adoption = read.value;
  const pending = adoption.status === 'PENDING_APPROVAL';
  const { page, size } = parseTemplateAccountsQuery(search);
  const accounts = pending
    ? await load(
        listTemplateAccounts(adoption.templateId, { page, size, language: adoption.languageCode }),
      )
    : null;
  const lastPage = accounts?.ok ? lastPageIfPastEnd(accounts.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(adoptionPath(adoption.id), search, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }

  const callerId = profile.user_id;
  const next = adoptionNextSteps(holder, adoption, callerId);
  // Never approve blind: the approver has to see the accounts it creates.
  const blind = accounts !== null && !accounts.ok && next.actions.includes('approve');
  const actions = blind ? next.actions.filter((action) => action !== 'approve') : next.actions;
  const names = await resolveUserNames(
    [adoption.createdBy, adoption.decidedBy].filter((id) => id !== null),
  );
  const by = (person: string, at: string | null) => {
    const who = personLabel(person, callerId, names);
    if (at === null) return who;
    const when = formatInstant(at, timeZone);
    return `${who}, ${when.date} at ${when.time}`;
  };
  const name = templateName(adoption.templateId, offered.ok ? offered.value.items : []);
  const language = languageName(adoption.languageCode);
  const items: DescriptionItem[] = [
    { label: 'Template', value: name },
    { label: 'Language of the names', value: language },
    { label: 'Requested by', value: by(adoption.createdBy, adoption.createdAt) },
    ...(adoption.decidedBy === null
      ? []
      : [
          {
            label: DECIDED_BY[adoption.status] ?? 'Decided by',
            value: by(adoption.decidedBy, adoption.decidedAt),
          },
        ]),
    ...(adoption.statusReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: adoption.statusReason }]),
    ...(adoption.accountCount === null
      ? []
      : [{ label: 'Accounts created', value: String(adoption.accountCount) }]),
    { label: 'Request ID', value: <CopyIdButton value={adoption.id} label="Request ID" /> },
  ];

  return (
    <>
      <RecordHero
        back={{ href: TEMPLATES_PATH, label: 'Back to chart templates' }}
        avatar={{ kind: 'icon', icon: <AccountTreeOutlined /> }}
        eyebrow={EYEBROW}
        title={name}
        subtitle={`Names in ${language}`}
        status={<AdoptionStatusChip status={adoption.status} />}
        actions={
          actions.length > 0 ? (
            <AdoptionActions
              adoptionId={adoption.id}
              subject={name}
              actions={actions}
              accountCount={accounts?.ok ? accounts.value.page.totalItems : 0}
              languageLabel={language}
              contextOrganisationId={
                selected.kind === 'resolved' ? selected.context.organization.id : undefined
              }
            />
          ) : undefined
        }
        note={blind ? UNREAD : next.note}
      />
      <PageStack>
        {adoption.status === 'APPROVED' && (
          <Alert
            severity="success"
            action={
              <Button component={NextLink} href="/accounting/accounts" color="inherit" size="small">
                Open the chart of accounts
              </Button>
            }
          >
            The accounts are active. Change them one at a time in the chart of accounts.
          </Alert>
        )}
        <SectionCard title="Details">
          <DescriptionList items={items} />
        </SectionCard>
        {accounts !== null && (
          <TemplateAccountsSection result={accounts} language={adoption.languageCode} />
        )}
      </PageStack>
    </>
  );
}
