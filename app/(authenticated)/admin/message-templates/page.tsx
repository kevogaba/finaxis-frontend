import type { Metadata } from 'next';
import {
  MessageTemplateList,
  type MessageTemplatesPageProps,
} from '@/modules/administration/message-templates/components/message-template-list';

export const metadata: Metadata = { title: 'Message templates' };

export default function MessageTemplatesPage({ searchParams }: MessageTemplatesPageProps) {
  return (
    <MessageTemplateList
      set="own"
      description="The wording of the messages to applicants and members. Yours is sent where you have written one, and the platform's everywhere else."
      searchParams={searchParams}
    />
  );
}
