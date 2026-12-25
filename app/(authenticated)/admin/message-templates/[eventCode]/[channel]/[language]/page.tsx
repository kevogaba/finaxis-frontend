import type { Metadata } from 'next';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import { HeaderActions } from '@/components/data-display/header-actions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { formatInstant } from '@/lib/format';
import { MessagePage } from '@/modules/administration/message-templates/components/message-page';
import { MessageText } from '@/modules/administration/message-templates/components/message-text';
import { messageEvent } from '@/modules/administration/message-templates/message-catalogue';
import {
  MESSAGE_TEMPLATES_PATH,
  messageFromPath,
  messageHref,
  type MessageRef,
} from '@/modules/administration/message-templates/message-template-query';
import {
  SENT_LABELS,
  sentWording,
} from '@/modules/administration/message-templates/message-template-rules';

export const metadata: Metadata = { title: 'Message template' };

export default async function MessageTemplatePage({ params }: { params: Promise<MessageRef> }) {
  const [address, timeZone] = await Promise.all([params, getOrganisationTimeZone()]);
  const message = messageFromPath(address);
  return (
    <MessagePage message={message} title="Message template">
      {({ wordings, title, subtitle, editable }) => {
        const { own, platform } = wordings;
        const sent = sentWording(wordings);
        return (
          <>
            <RecordHero
              back={{ href: MESSAGE_TEMPLATES_PATH, label: 'Back to message templates' }}
              avatar={{ kind: 'icon', icon: <SmsOutlined /> }}
              eyebrow="Administration · Message templates"
              title={title}
              subtitle={[subtitle, messageEvent(message.eventCode)?.sent]
                .filter(Boolean)
                .join(' · ')}
              status={
                <StatusChip
                  value={sent}
                  label={SENT_LABELS[sent]}
                  tone={sent === 'none' ? 'warning' : sent === 'own' ? 'success' : 'default'}
                />
              }
              actions={
                editable ? (
                  <HeaderActions
                    subject={title}
                    primary={{
                      id: 'edit',
                      label: own ? 'Edit your wording' : 'Write your own wording',
                      href: `${messageHref(message)}/edit`,
                    }}
                  />
                ) : undefined
              }
            />
            <PageStack>
              {own && (
                <SectionCard
                  title="Your institution's wording"
                  description={`Last changed on ${formatInstant(own.updatedAt, timeZone).date}. ${own.active ? 'This is what is sent.' : 'Switched off, so it is not sent.'}`}
                >
                  <MessageText template={own} />
                </SectionCard>
              )}
              {platform && (
                <SectionCard
                  title="The platform's wording"
                  description={
                    sent === 'platform'
                      ? 'This is what is sent.'
                      : 'Sent when your institution has no wording of its own, or has switched it off.'
                  }
                >
                  <MessageText template={platform} />
                </SectionCard>
              )}
            </PageStack>
          </>
        );
      }}
    </MessagePage>
  );
}
