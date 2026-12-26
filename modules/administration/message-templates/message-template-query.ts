import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { MESSAGE_CHANNELS, MESSAGE_EVENTS, PLATFORM_LANGUAGES } from './message-catalogue';

const DEFAULT_PAGE_SIZE = 20;

/** Whose wording a page is about: the institution's own, or the platform's defaults for them all. */
export type MessageSet = 'own' | 'defaults';

export const MESSAGE_PATHS: Record<MessageSet, string> = {
  own: '/admin/message-templates',
  defaults: '/platform-admin/message-templates',
};
const API_PATHS: Record<MessageSet, string> = {
  own: '/api/v1/tenant/notification-templates',
  defaults: '/api/v1/platform/notification-templates',
};

export interface MessageTemplateQuery {
  event?: string;
  channel?: string;
  language?: string;
  page: number;
  size: number;
}

/** The list's query, parsed from the URL. A value it doesn't know is dropped, never sent. */
export function parseMessageTemplateQuery(params: URLSearchParams): MessageTemplateQuery {
  const known = (name: string, values: readonly string[]) =>
    values.find((value) => value === params.get(name));
  return {
    ...parsePaging(params, DEFAULT_PAGE_SIZE),
    event: known(
      'event',
      MESSAGE_EVENTS.map(({ code }) => code),
    ),
    channel: known('channel', MESSAGE_CHANNELS),
    language: known('language', PLATFORM_LANGUAGES),
  };
}

export function messageTemplateListApiPath(
  query: MessageTemplateQuery,
  set: MessageSet = 'own',
): string {
  return `${API_PATHS[set]}${toQueryString({
    event_code: query.event,
    channel: query.channel,
    language: query.language,
    page: query.page,
    size: query.size,
  })}`;
}

export interface MessageRef {
  eventCode: string;
  channel: string;
  language: string;
}

/** An event code, a channel or a language, before it goes into a path. */
const SEGMENT = /^[A-Za-z][A-Za-z._-]{0,63}$/;

export const isMessageRef = (ref: MessageRef) =>
  [ref.eventCode, ref.channel, ref.language].every((part) => SEGMENT.test(part));

const pathOf = (base: string, { eventCode, channel, language }: MessageRef) =>
  [base, eventCode, channel, language].join('/');

/**
 * An address writes the event with hyphens, `member-kyc-due`: context selection returns to no address
 * holding a dot (`safeContextDestination`). No event code has a hyphen of its own.
 */
export const messageHref = (ref: MessageRef, set: MessageSet = 'own') =>
  pathOf(MESSAGE_PATHS[set], { ...ref, eventCode: ref.eventCode.replaceAll('.', '-') });
/** The message a page's address names. */
export const messageFromPath = (params: MessageRef): MessageRef => ({
  ...params,
  eventCode: params.eventCode.replaceAll('-', '.'),
});
export const messageApiPath = (ref: MessageRef, set: MessageSet = 'own') =>
  pathOf(API_PATHS[set], ref);
