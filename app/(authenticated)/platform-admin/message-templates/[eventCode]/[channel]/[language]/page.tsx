import type { Metadata } from 'next';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { formatInstant } from '@/lib/format';
import { MessagePage } from '@/modules/administration/message-templates/components/message-page';
import { MessageText } from '@/modules/administration/message-templates/components/message-text';
import { messageEvent } from '@/modules/administration/message-templates/message-catalogue';
import {
  MESSAGE_PATHS,
  messageFromPath,
  messageHref,
  type MessageRef,
} from '@/modules/administration/message-templates/message-template-query';

export const metadata: Metadata = { title: 'Message template' };

export default async function DefaultMessagePage({ params }: { params: Promise<MessageRef> }) {
  const [address, timeZone] = await Promise.all([params, getOrganisationTimeZone()]);
  const message = messageFromPath(address);
  return (
    <MessagePage set="defaults" message={message} title="Message template">
      {({ wordings: { platform }, title, subtitle, editable }) => (
        <>
          <RecordHero
            back={{ href: MESSAGE_PATHS.defaults, label: 'Back to message templates' }}
            avatar={{ kind: 'icon', icon: <SmsOutlined /> }}
            eyebrow="Platform administration · Message templates"
            title={title}
            subtitle={[subtitle, messageEvent(message.eventCode)?.sent].filter(Boolean).join(' · ')}
            actions={
              editable ? (
                <HeaderActions
                  subject={title}
                  primary={{
                    id: 'edit',
                    label: 'Edit wording',
                    href: `${messageHref(message, 'defaults')}/edit`,
                  }}
                />
              ) : undefined
            }
          />
          {platform && (
            <SectionCard
              title="The platform's wording"
              description={`Last changed on ${formatInstant(platform.updatedAt, timeZone).date}. Every institution without its own wording sends this.`}
            >
              <MessageText template={platform} />
            </SectionCard>
          )}
        </>
      )}
    </MessagePage>
  );
}
