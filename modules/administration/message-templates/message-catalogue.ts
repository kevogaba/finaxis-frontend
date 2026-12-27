/**
 * What the messages to applicants and members are called here, and what their placeholders mean. The
 * platform says which placeholders each takes (`message-template-contract.ts`).
 */

export const MESSAGE_CHANNELS = ['SMS', 'EMAIL'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

/** The languages the platform has its own wording in. */
export const PLATFORM_LANGUAGES = ['en', 'sw'] as const;

const PLACEHOLDER_MEANINGS: Partial<Record<string, string>> = {
  member_name: 'the person’s name',
  society_name: 'the institution’s name',
  member_number: 'the member number',
  due_date: 'the date the records are due',
  code: 'the confirmation code',
};

/** What a placeholder becomes when the message is sent, or `null` for one newer than this list. */
export const placeholderMeaning = (name: string) => PLACEHOLDER_MEANINGS[name] ?? null;

export interface MessageEvent {
  code: string;
  label: string;
  /** When it is sent. */
  sent: string;
}

const event = (code: string, label: string, sent: string): MessageEvent => ({ code, label, sent });

export const MESSAGE_EVENTS: readonly MessageEvent[] = [
  event(
    'member.application.submitted',
    'Application submitted',
    'Sent when an application is submitted.',
  ),
  event(
    'member.application.returned',
    'Application returned',
    'Sent when an application goes back for correction.',
  ),
  event(
    'member.application.rejected',
    'Application rejected',
    'Sent when an application is rejected.',
  ),
  event(
    'member.application.approved',
    'Application approved',
    'Sent when an application is approved.',
  ),
  event('member.admitted', 'Member admitted', 'Sent when a person becomes a member.'),
  event('member.kyc.due', 'Records due for review', 'Sent when a review of the records is due.'),
  event(
    'member.kyc.expired',
    'Records out of date',
    'Sent when a member’s records are out of date.',
  ),
  event('member.suspended', 'Member suspended', 'Sent when a member is suspended.'),
  event('member.dormant', 'Member dormant', 'Sent when a member becomes dormant.'),
  event('member.exit.requested', 'Exit requested', 'Sent when an exit is requested.'),
  event('member.exited', 'Member exited', 'Sent when a member has left.'),
  event(
    'member.deceased.nominee',
    'Member died, to their nominee',
    'Sent to each nominee once the exit of a member who died is complete. The name in it is the member’s.',
  ),
  event(
    'member.contact.changed',
    'Phone number changed',
    'Sent to the number it was, when a member’s phone number changes.',
  ),
  event(
    'member.shares.overdue',
    'Payment for shares behind',
    'Sent when a member has paid less for their shares than is due.',
  ),
  event(
    'member.acknowledgement.requested',
    'Confirmation code',
    'Sent when a person has to confirm something to an officer.',
  ),
];

export const messageEvent = (code: string) => MESSAGE_EVENTS.find((known) => known.code === code);

export const eventLabel = (code: string) => messageEvent(code)?.label ?? code;

export const channelLabel = (channel: string) => (channel === 'EMAIL' ? 'Email' : channel);
