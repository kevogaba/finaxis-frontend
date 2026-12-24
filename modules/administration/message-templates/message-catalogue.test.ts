import { describe, expect, it } from 'vitest';
import { eventLabel, MESSAGE_EVENTS, messageEvent, takesChannel } from './message-catalogue';

describe('the message catalogue', () => {
  // The platform publishes neither the events nor their placeholders (MG-9), so this copy of
  // `NotificationEvent` is pinned here: a change there has to be made here too.
  it('is the platform’s, event by event', () => {
    expect(
      MESSAGE_EVENTS.map(({ code, placeholders, channels, required }) => [
        code,
        placeholders.join(' '),
        channels.join(' '),
        required.join(' '),
      ]),
    ).toEqual([
      ['member.application.submitted', 'member_name society_name', 'SMS EMAIL', ''],
      ['member.application.returned', 'member_name society_name', 'SMS EMAIL', ''],
      ['member.application.rejected', 'member_name society_name', 'SMS EMAIL', ''],
      ['member.application.approved', 'member_name society_name', 'SMS EMAIL', ''],
      ['member.admitted', 'member_name society_name member_number', 'SMS EMAIL', ''],
      ['member.kyc.due', 'member_name society_name member_number due_date', 'SMS EMAIL', ''],
      ['member.kyc.expired', 'member_name society_name member_number', 'SMS EMAIL', ''],
      ['member.suspended', 'member_name society_name member_number', 'SMS EMAIL', ''],
      ['member.dormant', 'member_name society_name member_number', 'SMS EMAIL', ''],
      ['member.exit.requested', 'member_name society_name member_number', 'SMS EMAIL', ''],
      ['member.exited', 'member_name society_name member_number', 'SMS EMAIL', ''],
      ['member.acknowledgement.requested', 'member_name society_name code', 'SMS', 'code'],
    ]);
  });

  it('shows an event it does not know by its code', () => {
    expect(eventLabel('member.admitted')).toBe('Member admitted');
    expect(eventLabel('member.new')).toBe('member.new');
    expect(messageEvent('member.new')).toBeUndefined();
  });

  it('knows the channels an event is sent on', () => {
    expect(takesChannel('member.acknowledgement.requested', 'SMS')).toBe(true);
    expect(takesChannel('member.acknowledgement.requested', 'EMAIL')).toBe(false);
    expect(takesChannel('member.new', 'SMS')).toBe(false);
  });
});
