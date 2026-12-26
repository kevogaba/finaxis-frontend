import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import {
  channelLabel,
  MESSAGE_CHANNELS,
  MESSAGE_EVENTS,
  PLATFORM_LANGUAGES,
} from '../message-catalogue';
import {
  MESSAGE_PATHS,
  parseMessageTemplateQuery,
  type MessageSet,
} from '../message-template-query';
import { listMessageTemplates } from '../message-template-service';
import { MESSAGE_SETS } from './message-page';
import { MessageTemplateTable } from './message-template-table';

export interface MessageTemplatesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The list of texts, of an institution beside the platform's, or of the platform's defaults alone. */
export async function MessageTemplateList({
  set,
  description,
  searchParams,
}: MessageTemplatesPageProps & { set: MessageSet; description: string }) {
  const params = toSearchParams(await searchParams);
  const query = parseMessageTemplateQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow={MESSAGE_SETS[set].eyebrow}
      title="Message templates"
      description={description}
    />
  );

  // The nav hides this page without the view; a direct visit gets the inline state, with no read.
  const allowed = canTenantWide(holder, 'notification_template.view');
  const [templates, timeZone] = allowed
    ? await Promise.all([load(listMessageTemplates(query, set)), getOrganisationTimeZone()])
    : [null, 'UTC'];
  if (!templates?.ok) {
    return (
      <>
        {header}
        <Paper>
          {!templates || templates.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={templates.problem} />
          )}
        </Paper>
      </>
    );
  }

  const { items, page } = templates.value;
  const redirectPage = lastPageIfPastEnd(page);
  if (redirectPage !== null) {
    redirect(
      hrefWith(MESSAGE_PATHS[set], params, {
        page: redirectPage === 0 ? null : String(redirectPage),
      }),
    );
  }

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'template' : 'templates'}`}
            fields={[
              {
                kind: 'select',
                name: 'event',
                label: 'Message',
                allLabel: 'All messages',
                options: MESSAGE_EVENTS.map(({ code, label }) => ({ value: code, label })),
              },
              {
                kind: 'select',
                name: 'channel',
                label: 'Channel',
                allLabel: 'All channels',
                options: MESSAGE_CHANNELS.map((channel) => ({
                  value: channel,
                  label: channelLabel(channel),
                })),
              },
              {
                kind: 'select',
                name: 'language',
                label: 'Language',
                allLabel: 'All languages',
                options: PLATFORM_LANGUAGES.map((code) => ({
                  value: code,
                  label: languageName(code),
                })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {items.length === 0 ? (
              <EmptyState
                title="No message templates"
                description="No message templates match these filters."
              />
            ) : (
              <MessageTemplateTable set={set} templates={items} timeZone={timeZone} />
            )}
            <TablePaginationBar page={page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
