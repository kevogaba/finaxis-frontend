import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { messageTemplatePageSchema } from './message-template-contract';
import {
  messageTemplateListApiPath,
  type MessageRef,
  type MessageTemplateQuery,
} from './message-template-query';
import { wordingsOf } from './message-template-rules';

/** One page of the texts, the institution's own first, under `notification_template.view`. */
export function listMessageTemplates(query: MessageTemplateQuery) {
  return apiGet(messageTemplateListApiPath(query), messageTemplatePageSchema);
}

/** One message's texts: the filters name one key, so there are at most two, and no other read of one. */
export async function readMessageWordings({ eventCode, channel, language }: MessageRef) {
  const { items } = await listMessageTemplates({
    event: eventCode,
    channel,
    language,
    page: 0,
    size: 10,
  });
  return wordingsOf(items);
}

/** The same, once per request for the pages. */
export const getMessageWordings = cache(
  async (eventCode: string, channel: string, language: string) =>
    await readMessageWordings({ eventCode, channel, language }),
);
