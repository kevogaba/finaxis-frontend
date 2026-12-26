import { describe, expect, it } from 'vitest';
import { safeContextDestination } from '@/auth/context-destination';
import {
  isMessageRef,
  messageApiPath,
  messageFromPath,
  messageHref,
  messageTemplateListApiPath,
  parseMessageTemplateQuery,
} from './message-template-query';

const parse = (search: string) => parseMessageTemplateQuery(new URLSearchParams(search));

describe('the message templates’ addresses', () => {
  it('sends the filters it knows, and drops the rest', () => {
    expect(
      messageTemplateListApiPath(
        parse('event=member.kyc.due&channel=SMS&language=sw&page=2&size=50'),
      ),
    ).toBe(
      '/api/v1/tenant/notification-templates?event_code=member.kyc.due&channel=SMS&language=sw&page=2&size=50',
    );
    expect(messageTemplateListApiPath(parse('event=x&channel=FAX&language=<script>'))).toBe(
      '/api/v1/tenant/notification-templates?page=0&size=20',
    );
  });

  it('names one message by its event, channel and language', () => {
    const ref = { eventCode: 'member.kyc.due', channel: 'SMS', language: 'sw' };
    expect(messageHref(ref)).toBe('/admin/message-templates/member-kyc-due/SMS/sw');
    expect(messageApiPath(ref)).toBe('/api/v1/tenant/notification-templates/member.kyc.due/SMS/sw');
    expect(messageFromPath({ ...ref, eventCode: 'member-kyc-due' })).toEqual(ref);
    expect(isMessageRef(ref)).toBe(true);
    expect(isMessageRef({ ...ref, eventCode: '..' })).toBe(false);
    expect(isMessageRef({ ...ref, language: 'sw/../en' })).toBe(false);
  });

  it('keeps the platform’s defaults at addresses of their own', () => {
    const ref = { eventCode: 'member.kyc.due', channel: 'SMS', language: 'sw' };
    expect(messageHref(ref, 'defaults')).toBe(
      '/platform-admin/message-templates/member-kyc-due/SMS/sw',
    );
    expect(messageApiPath(ref, 'defaults')).toBe(
      '/api/v1/platform/notification-templates/member.kyc.due/SMS/sw',
    );
    expect(messageTemplateListApiPath(parse('language=sw'), 'defaults')).toBe(
      '/api/v1/platform/notification-templates?language=sw&page=0&size=20',
    );
  });

  it('gives a message an address that choosing an organisation returns to', () => {
    const href = messageHref({ eventCode: 'member.kyc.due', channel: 'SMS', language: 'sw' });
    expect(safeContextDestination(href)).toBe(href);
  });
});
