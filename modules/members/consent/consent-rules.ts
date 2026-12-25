import { humanizeEnum } from '@/components/data-display/status-chip';
import type { Consent } from './consent-contract';

export const CONSENT_PURPOSES = ['PROCESSING', 'MARKETING', 'CREDIT_BUREAU'] as const;
export const CONSENT_CHANNELS = ['SMS', 'EMAIL'] as const;
export const CONSENT_METHODS = ['SIGNED_FORM', 'IN_PERSON', 'SMS'] as const;

const PURPOSES: Record<string, string> = {
  PROCESSING: 'Keeping and using their details',
  MARKETING: 'Marketing messages',
  CREDIT_BUREAU: 'Sharing with a credit bureau',
};
const CHANNELS: Record<string, string> = { SMS: 'Text message', EMAIL: 'Email' };
const METHODS: Record<string, string> = {
  SIGNED_FORM: 'Signed form',
  IN_PERSON: 'In person',
  SMS: 'Text message',
};

export const purposeLabel = (purpose: string) => PURPOSES[purpose] ?? humanizeEnum(purpose);
export const channelLabel = (channel: string | null) =>
  channel === null ? 'Every channel' : (CHANNELS[channel] ?? humanizeEnum(channel));
export const methodLabel = (method: string) => METHODS[method] ?? humanizeEnum(method);

/** An entry's subject: the channel matters for marketing alone. */
export const consentSubject = ({ purpose, channel }: Pick<Consent, 'purpose' | 'channel'>) =>
  purpose === 'MARKETING'
    ? `${purposeLabel(purpose)}, ${channelLabel(channel).toLowerCase()}`
    : purposeLabel(purpose);

export interface ConsentStanding {
  purpose: string;
  channel: string | null;
  /** The entry that decides; none means nobody has asked, so there is no consent. */
  entry: Consent | null;
}

const fraction = ({ recordedAt }: Consent) => /\.(\d+)/.exec(recordedAt)?.[1]?.padEnd(9, '0') ?? '';

/** The platform's own order: `recorded_at`, kept to the microsecond where a Date stops at the
 * millisecond, then the id, which grows with time. */
const latestFirst = (a: Consent, b: Consent) =>
  Date.parse(b.recordedAt) - Date.parse(a.recordedAt) ||
  fraction(b).localeCompare(fraction(a)) ||
  b.id.localeCompare(a.id);

/** What the member agrees to now, one line for each thing that can be asked. An entry for every
 * channel and one for a single channel can both be current: the later one decides. */
export function consentStanding(current: readonly Consent[]): ConsentStanding[] {
  const deciding = (purpose: string, channel: string | null): ConsentStanding => ({
    purpose,
    channel,
    entry:
      current
        .filter(
          (entry) =>
            entry.purpose === purpose && (entry.channel === null || entry.channel === channel),
        )
        .toSorted(latestFirst)[0] ?? null,
  });
  return [
    deciding('PROCESSING', null),
    deciding('CREDIT_BUREAU', null),
    ...CONSENT_CHANNELS.map((channel) => deciding('MARKETING', channel)),
  ];
}

/** Whether saying no to this ends a consent in force, which also opens a data request. */
export const endsConsent = (
  standing: readonly Pick<ConsentStanding, 'purpose' | 'channel' | 'entry'>[],
  purpose: string,
  channel: string | null,
): boolean =>
  standing.some(
    (line) =>
      line.purpose === purpose &&
      (channel === null || line.channel === null || line.channel === channel) &&
      line.entry?.granted === true,
  );
