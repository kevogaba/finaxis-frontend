import { describe, expect, it } from 'vitest';
import { eventLabel, MESSAGE_EVENTS, messageEvent, placeholderMeaning } from './message-catalogue';

describe('the message catalogue', () => {
  it('names each message the platform sends', () => {
    expect(MESSAGE_EVENTS.map(({ code }) => code)).toEqual([
      'member.application.submitted',
      'member.application.returned',
      'member.application.rejected',
      'member.application.approved',
      'member.admitted',
      'member.kyc.due',
      'member.kyc.expired',
      'member.suspended',
      'member.dormant',
      'member.exit.requested',
      'member.exited',
      'member.deceased.nominee',
      'member.contact.changed',
      'member.shares.overdue',
      'member.acknowledgement.requested',
    ]);
  });

  it('shows an event it does not know by its code', () => {
    expect(eventLabel('member.admitted')).toBe('Member admitted');
    expect(eventLabel('member.new')).toBe('member.new');
    expect(messageEvent('member.new')).toBeUndefined();
  });

  it('says what a placeholder becomes, and nothing of one it does not know', () => {
    expect(placeholderMeaning('member_name')).toBe('the person’s name');
    expect(placeholderMeaning('share_balance')).toBeNull();
  });
});
