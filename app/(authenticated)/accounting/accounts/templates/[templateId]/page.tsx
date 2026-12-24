import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { TemplateAccountsSection } from '@/modules/accounting/chart-templates/components/template-accounts-section';
import { RequestTemplateButton } from '@/modules/accounting/chart-templates/components/template-actions-bar';
import {
  adoptionPath,
  canReadTemplates,
  canRequestTemplate,
  chooseLanguage,
  isTemplateNotFound,
  parseTemplateAccountsQuery,
  requestBlock,
  templateLabel,
  templatePath,
  TEMPLATES_PATH,
  templateName,
  type RequestBlock,
} from '@/modules/accounting/chart-templates/template-rules';
import {
  listOfferedTemplates,
  listTemplateAccounts,
  readRequestState,
  templateLanguages,
} from '@/modules/accounting/chart-templates/template-service';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';

export const metadata: Metadata = { title: 'Chart template' };

const EYEBROW = 'Accounting · Chart template';

interface TemplatePageProps {
  params: Promise<{ templateId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Why no request can be made, with a link to the request in the way. */
function BlockNotice({ block }: { block: RequestBlock }) {
  if (block.kind === 'chart-started') {
    return (
      <Alert severity="info">
        Your chart of accounts already has accounts, so a template can no longer be adopted.
      </Alert>
    );
  }
  return (
    <Alert
      severity="info"
      action={
        <Button
          component={NextLink}
          href={adoptionPath(block.adoptionId)}
          color="inherit"
          size="small"
        >
          Open the request
        </Button>
      }
    >
      {block.kind === 'pending'
        ? 'A request for a chart template is waiting for approval.'
        : 'Your institution already adopted a chart template. It can only do so once.'}
    </Alert>
  );
}

/** One offered template: its accounts in one language, and the request to adopt it. */
export default async function ChartTemplatePage({ params, searchParams }: TemplatePageProps) {
  const { templateId } = await params;
  if (!UUID_PATTERN.test(templateId)) notFound();
  const search = toSearchParams(await searchParams);
  const query = parseTemplateAccountsQuery(search);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canReadTemplates(holder)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Chart template" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const mayRequest = canRequestTemplate(holder);
  const languages = await templateLanguages(holder);
  const language = chooseLanguage(languages, query.language);
  const [offered, accounts, state] = await Promise.all([
    load(listOfferedTemplates()),
    load(listTemplateAccounts(templateId, { page: query.page, size: query.size, language })),
    mayRequest ? load(readRequestState()) : null,
  ]);
  if (!accounts.ok && isTemplateNotFound(accounts.problem.code)) notFound();
  const lastPage = accounts.ok ? lastPageIfPastEnd(accounts.value.page) : null;
  if (lastPage !== null) {
    redirect(
      hrefWith(templatePath(templateId), search, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }

  const templates = offered.ok ? offered.value.items : [];
  const template = templates.find((candidate) => candidate.id === templateId);
  const block = state?.ok ? requestBlock(state.value) : null;
  const subject = template ? templateLabel(template) : templateName(templateId, templates);

  return (
    <>
      <RecordHero
        back={{ href: TEMPLATES_PATH, label: 'Back to chart templates' }}
        avatar={{ kind: 'icon', icon: <AccountTreeOutlined /> }}
        eyebrow={EYEBROW}
        title={templateName(templateId, templates)}
        subtitle={template && `${template.code}, version ${template.versionNumber}`}
        actions={
          // Nothing to request while the accounts, or what stands in the way, can't be read.
          mayRequest && state?.ok && block === null && accounts.ok ? (
            <RequestTemplateButton
              templateId={templateId}
              subject={subject}
              languageCode={language}
              languageLabel={languageName(language)}
              accountCount={accounts.value.page.totalItems}
              contextOrganisationId={resolved?.context.organization.id}
            />
          ) : undefined
        }
      />
      <PageStack>
        {block && <BlockNotice block={block} />}
        {state !== null && !state.ok && (
          <Alert severity="warning">
            We couldn&apos;t check whether a template can be requested. Refresh the page.
          </Alert>
        )}
        {!languages.complete && (
          <Alert severity="info">
            Only English is shown, because your regulatory pack&apos;s languages couldn&apos;t be
            read. Someone who can view the regulatory profile sees every language.
          </Alert>
        )}
        <TemplateAccountsSection result={accounts} language={language} languages={languages} />
      </PageStack>
    </>
  );
}
