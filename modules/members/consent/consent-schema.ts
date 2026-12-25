import { z } from 'zod';
import { CONSENT_CHANNELS, CONSENT_METHODS, CONSENT_PURPOSES } from './consent-rules';

export const WORDING_MAX = 40;
export const EVERY_CHANNEL = 'ALL';

const oneOf = (values: readonly string[], message: string) =>
  z.string().refine((value) => values.includes(value), message);

export const consentFormSchema = z.object({
  purpose: oneOf(CONSENT_PURPOSES, 'Choose what they were asked about.'),
  /** Read for marketing only. */
  channel: oneOf([EVERY_CHANNEL, ...CONSENT_CHANNELS], 'Choose a channel.'),
  answer: oneOf(['YES', 'NO'], 'Choose their answer.'),
  method: oneOf(CONSENT_METHODS, 'Choose how they answered.'),
  wording: z
    .string()
    .trim()
    .min(1, 'Enter the version of the wording they were given.')
    .max(WORDING_MAX, `Use ${String(WORDING_MAX)} characters or fewer.`)
    .regex(/^[A-Za-z0-9._-]*$/, 'Use letters, digits, dots, hyphens and underscores only.'),
});
export type ConsentFormValues = z.input<typeof consentFormSchema>;

export const consentWire = (values: z.output<typeof consentFormSchema>) => ({
  purpose: values.purpose,
  ...(values.purpose === 'MARKETING' && values.channel !== EVERY_CHANNEL
    ? { channel: values.channel }
    : {}),
  granted: values.answer === 'YES',
  method: values.method,
  wording_version: values.wording,
});
