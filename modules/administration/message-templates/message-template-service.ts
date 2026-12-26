import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { messageTemplatePageSchema } from './message-template-contract';
import {
  messageTemplateListApiPath,
  type MessageRef,
  type MessageSet,
  type MessageTemplateQuery,
} from './message-template-query';
import { wordingsOf } from './message-template-rules';

/** One page of the texts, the institution's own first, or of the defaults alone. */
export function listMessageTemplates(query: MessageTemplateQuery, set: MessageSet = 'own') {
  return apiGet(messageTemplateListApiPath(query, set), messageTemplatePageSchema);
}

/** One message's texts: the filters name one key, so there are at most two, and no other read of one. */
export async function readMessageWordings(
  { eventCode, channel, language }: MessageRef,
  set: MessageSet = 'own',
) {
  const { items } = await listMessageTemplates(
    { event: eventCode, channel, language, page: 0, size: 10 },
    set,
  );
  return wordingsOf(items);
}

/** The same, once per request for the pages. */
export const getMessageWordings = cache(
  async (eventCode: string, channel: string, language: string, set: MessageSet) =>
    await readMessageWordings({ eventCode, channel, language }, set),
);
