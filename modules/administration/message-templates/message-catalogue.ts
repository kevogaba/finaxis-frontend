/**
 * The messages the platform sends to applicants and members, copied from its `NotificationEvent`:
 * no route publishes them or the placeholders each takes (`docs/backend-member-gaps.md` MG-9).
 * `message-catalogue.test.ts` pins the copy.
 */

export const MESSAGE_CHANNELS = ['SMS', 'EMAIL'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

/** The languages the platform has its own wording in. */
export const PLATFORM_LANGUAGES = ['en', 'sw'] as const;

/** What each placeholder becomes when the message is sent. */
export const PLACEHOLDER_MEANINGS = {
  member_name: 'the person’s name',
  society_name: 'your institution’s name',
  member_number: 'the member number',
  due_date: 'the date the records are due',
  code: 'the confirmation code',
} as const;
export type Placeholder = keyof typeof PLACEHOLDER_MEANINGS;

export interface MessageEvent {
  code: string;
  label: string;
  /** When it is sent. */
  sent: string;
  placeholders: readonly Placeholder[];
  channels: readonly MessageChannel[];
  /** What its text can't leave out. */
  required: readonly Placeholder[];
}

const APPLICANT = ['member_name', 'society_name'] as const;
const MEMBER = [...APPLICANT, 'member_number'] as const;

const event = (
  code: string,
  label: string,
  sent: string,
  placeholders: readonly Placeholder[],
  over: Partial<MessageEvent> = {},
): MessageEvent => ({
  code,
  label,
  sent,
  placeholders,
  channels: MESSAGE_CHANNELS,
  required: [],
  ...over,
});

export const MESSAGE_EVENTS: readonly MessageEvent[] = [
  event(
    'member.application.submitted',
    'Application submitted',
    'Sent when an application is submitted.',
    APPLICANT,
  ),
  event(
    'member.application.returned',
    'Application returned',
    'Sent when an application goes back for correction.',
    APPLICANT,
  ),
  event(
    'member.application.rejected',
    'Application rejected',
    'Sent when an application is rejected.',
    APPLICANT,
  ),
  event(
    'member.application.approved',
    'Application approved',
    'Sent when an application is approved.',
    APPLICANT,
  ),
  event('member.admitted', 'Member admitted', 'Sent when a person becomes a member.', MEMBER),
  event('member.kyc.due', 'Records due for review', 'Sent when a review of the records is due.', [
    ...MEMBER,
    'due_date',
  ]),
  event(
    'member.kyc.expired',
    'Records out of date',
    'Sent when a member’s records are out of date.',
    MEMBER,
  ),
  event('member.suspended', 'Member suspended', 'Sent when a member is suspended.', MEMBER),
  event('member.dormant', 'Member dormant', 'Sent when a member becomes dormant.', MEMBER),
  event('member.exit.requested', 'Exit requested', 'Sent when an exit is requested.', MEMBER),
  event('member.exited', 'Member exited', 'Sent when a member has left.', MEMBER),
  event(
    'member.acknowledgement.requested',
    'Confirmation code',
    'Sent when a person has to confirm something to an officer.',
    [...APPLICANT, 'code'],
    { channels: ['SMS'], required: ['code'] },
  ),
];

export const messageEvent = (code: string) => MESSAGE_EVENTS.find((known) => known.code === code);

export const eventLabel = (code: string) => messageEvent(code)?.label ?? code;

export const channelLabel = (channel: string) => (channel === 'EMAIL' ? 'Email' : channel);

export const takesChannel = (code: string, channel: string) =>
  messageEvent(code)?.channels.some((known) => known === channel) ?? false;
