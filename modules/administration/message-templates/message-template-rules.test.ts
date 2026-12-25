import { describe, expect, it } from 'vitest';
import type { MessageTemplate } from './message-template-contract';
import { sentWording, wordingLabel, wordingsOf } from './message-template-rules';

const template = (over: Partial<MessageTemplate>): MessageTemplate => ({
  id: 't-1',
  eventCode: 'member.admitted',
  channel: 'SMS',
  language: 'en',
  subject: null,
  body: 'Welcome.',
  active: true,
  own: false,
  updatedAt: '2026-09-01T08:00:00Z',
  rowVersion: 0,
  placeholders: [],
  requiredPlaceholders: [],
  ...over,
});
const platform = template({});
const own = template({ id: 't-2', own: true });

describe('whose wording is sent', () => {
  it('is the institution’s while it is on, then the platform’s', () => {
    expect(wordingsOf([own, platform])).toEqual({ own, platform });
    expect(sentWording(wordingsOf([own, platform]))).toBe('own');
    expect(sentWording(wordingsOf([{ ...own, active: false }, platform]))).toBe('platform');
    expect(sentWording(wordingsOf([platform]))).toBe('platform');
    expect(sentWording(wordingsOf([{ ...own, active: false }]))).toBe('none');
  });

  it('says so of a row in the list', () => {
    expect([platform, own, { ...own, active: false }].map(wordingLabel)).toEqual([
      "Platform's",
      "Your institution's",
      "Your institution's, off",
    ]);
  });
});
