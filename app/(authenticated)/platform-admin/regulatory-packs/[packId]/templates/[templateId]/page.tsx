import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import { TemplateAccountsSection } from '@/modules/accounting/chart-templates/components/template-accounts-section';
import {
  isTemplateNotFound,
  parseTemplateAccountsQuery,
} from '@/modules/accounting/chart-templates/template-rules';
import { CHART_TEMPLATE_STATUSES, labelFor } from '@/modules/accounting/reference-data';
import { isPackId } from '@/modules/platform-administration/regulatory/pack-query';
import { packPath } from '@/modules/platform-administration/regulatory/reference-data-query';
import {
  getPackTemplate,
  listPackTemplateAccounts,
} from '@/modules/platform-administration/regulatory/reference-data-service';

export const metadata: Metadata = { title: 'Chart template' };

const EYEBROW = 'Platform administration · Chart template';

interface PackTemplatePageProps {
  params: Promise<{ packId: string; templateId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One of a pack's chart templates: its facts and its accounts, named in every language. */
export default async function PackTemplatePage({ params, searchParams }: PackTemplatePageProps) {
  const { packId, templateId } = await params;
  if (!isPackId(packId) || !isPackId(templateId)) notFound(); // before any read
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const plainHeader = <PageHeader eyebrow={EYEBROW} title="Chart template" />;
  if (!canTenantWide(holder, 'regulatory_pack.view')) {
    return (
      <>
        {plainHeader}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const urlParams = toSearchParams(await searchParams);
  const { page, size } = parseTemplateAccountsQuery(urlParams);
  const [read, accounts] = await Promise.all([
    load(getPackTemplate(templateId)),
    load(listPackTemplateAccounts(templateId, { page, size })),
  ]);
  if (!read.ok) {
    if (isTemplateNotFound(read.problem.code)) notFound();
    return (
      <>
        {plainHeader}
        <Paper>
          {read.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={read.problem} />
          )}
        </Paper>
      </>
    );
  }
  const template = read.value;
  // Read by its own id alone: another pack's template doesn't belong at this address.
  if (template.packId.toLowerCase() !== packId.toLowerCase()) notFound();
  const base = packPath(packId);
  const lastPage = accounts.ok ? lastPageIfPastEnd(accounts.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(`${base}/templates/${templateId}`, urlParams, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }

  return (
    <>
      <RecordHero
        back={{ href: `${base}/templates`, label: "Back to the pack's chart templates" }}
        avatar={{ kind: 'icon', icon: <AccountTreeOutlined /> }}
        eyebrow={EYEBROW}
        title={template.name}
        subtitle={`Version ${template.versionNumber}`}
        status={
          <StatusChip
            value={template.status}
            label={labelFor(CHART_TEMPLATE_STATUSES, template.status)}
          />
        }
      />
      <PageStack>
        <SectionCard title="Details">
          <DescriptionList
            items={[
              { label: 'Code', value: template.code },
              { label: 'Version', value: String(template.versionNumber) },
              { label: 'Offered from', value: formatBusinessDate(template.effectiveFrom, 'short') },
            ]}
          />
        </SectionCard>
        <TemplateAccountsSection result={accounts} />
      </PageStack>
    </>
  );
}
