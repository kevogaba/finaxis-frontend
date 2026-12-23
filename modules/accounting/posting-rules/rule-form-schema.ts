import { z } from 'zod';
import { EVENT_CODE_PATTERN } from './posting-rule-query';

export const ruleFields = {
  code: z
    .string()
    .trim()
    .min(1, 'Give a code.')
    .regex(
      /^[A-Za-z0-9._-]{1,64}$/,
      'Use up to 64 letters, digits, dots, underscores or hyphens, with no spaces.',
    ),
  name: z.string().trim().min(1, 'Give a name.').max(200, 'Keep the name to 200 characters.'),
  description: z.string().trim().max(1000, 'Keep the description to 1,000 characters.'),
  eventCode: z
    .string()
    .trim()
    .min(1, 'Give the event code.')
    .regex(
      EVENT_CODE_PATTERN,
      'Use up to 64 capital letters, digits and underscores, starting with a letter.',
    ),
  productClass: z
    .string()
    .trim()
    .regex(
      /^[A-Z][A-Z0-9_:.-]{0,63}$/,
      'Use up to 64 capital letters, digits, underscores, colons, dots or hyphens, starting with a letter.',
    )
    .or(z.literal('')),
  currencyCode: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code, e.g. KES.')
    .or(z.literal('')),
};

export const ruleFormSchema = z.object(ruleFields);

export type RuleFormValues = z.infer<typeof ruleFormSchema>;

export const RULE_FIELD_NAMES = [
  'code',
  'name',
  'description',
  'eventCode',
  'productClass',
  'currencyCode',
] as const satisfies readonly (keyof RuleFormValues)[];
