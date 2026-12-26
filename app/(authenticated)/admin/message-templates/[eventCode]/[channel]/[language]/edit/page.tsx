import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { MessagePage } from '@/modules/administration/message-templates/components/message-page';
import { MessageTemplateForm } from '@/modules/administration/message-templates/components/message-template-form';
import {
  messageFromPath,
  type MessageRef,
} from '@/modules/administration/message-templates/message-template-query';

export const metadata: Metadata = { title: 'Edit wording' };

export default async function EditMessageTemplatePage({ params }: { params: Promise<MessageRef> }) {
  const message = messageFromPath(await params);
  return (
    <MessagePage message={message} title="Edit wording">
      {({ wordings: { own, platform }, title, subtitle, editable, contextOrganisationId }) => {
        const start = own ?? platform;
        return (
          <>
            <PageHeader
              eyebrow={`Administration · Message templates · ${title}`}
              title="Edit wording"
              description={
                own
                  ? "While your wording is switched on, it is sent instead of the platform's."
                  : "This starts from the platform's wording. While yours is switched on, it is sent instead."
              }
            />
            {editable ? (
              <SectionCard title={subtitle}>
                <MessageTemplateForm
                  key={own?.rowVersion ?? 'new'}
                  message={message}
                  defaults={{
                    subject: start?.subject ?? '',
                    body: start?.body ?? '',
                    active: own?.active ?? true,
                  }}
                  ownVersion={own?.rowVersion ?? null}
                  placeholders={start?.placeholders ?? []}
                  requiredPlaceholders={start?.requiredPlaceholders ?? []}
                  contextOrganisationId={contextOrganisationId}
                />
              </SectionCard>
            ) : (
              <Paper>
                <ForbiddenState />
              </Paper>
            )}
          </>
        );
      }}
    </MessagePage>
  );
}
