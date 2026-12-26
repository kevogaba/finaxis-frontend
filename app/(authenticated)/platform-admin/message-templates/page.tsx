import type { Metadata } from 'next';
import {
  MessageTemplateList,
  type MessageTemplatesPageProps,
} from '@/modules/administration/message-templates/components/message-template-list';

export const metadata: Metadata = { title: 'Message templates' };

export default function DefaultMessageTemplatesPage({ searchParams }: MessageTemplatesPageProps) {
  return (
    <MessageTemplateList
      set="defaults"
      description="The platform's wording of the messages to applicants and members. An institution sends it wherever it has no wording of its own."
      searchParams={searchParams}
    />
  );
}
