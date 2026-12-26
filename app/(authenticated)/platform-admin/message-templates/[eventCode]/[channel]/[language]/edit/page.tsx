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

export default async function EditDefaultMessagePage({ params }: { params: Promise<MessageRef> }) {
  const message = messageFromPath(await params);
  return (
    <MessagePage set="defaults" message={message} title="Edit wording">
      {({ wordings: { platform }, title, subtitle, editable, contextOrganisationId }) => (
        <>
          <PageHeader
            eyebrow={`Platform administration · Message templates · ${title}`}
            title="Edit wording"
            description="This changes at once what every institution without its own wording sends."
          />
          {editable && platform ? (
            <SectionCard title={subtitle}>
              <MessageTemplateForm
                key={platform.rowVersion}
                set="defaults"
                message={message}
                defaults={{ subject: platform.subject ?? '', body: platform.body, active: true }}
                ownVersion={platform.rowVersion}
                placeholders={platform.placeholders}
                requiredPlaceholders={platform.requiredPlaceholders}
                contextOrganisationId={contextOrganisationId}
              />
            </SectionCard>
          ) : (
            <Paper>
              <ForbiddenState />
            </Paper>
          )}
        </>
      )}
    </MessagePage>
  );
}
