import { z } from 'zod';
import { PHONE_INVALID, toE164 } from '@/lib/phone';

/** What a member can be searched by. The platform takes exactly one at a time. */
export const SEARCH_BY = ['name', 'number', 'identifier'] as const;

/** The platform's identifier types, in the order a person is most likely to be holding one. */
export const IDENTIFIER_TYPES = [
  'NATIONAL_ID',
  'PHONE',
  'EMAIL',
  'PASSPORT',
  'TAX_ID',
  'REGISTRATION_NUMBER',
] as const;

const MIN_NAME = 3;

const RULES = {
  name: { max: 200, missing: `Enter at least ${MIN_NAME} characters of the name.` },
  number: { max: 100, missing: 'Enter the whole member number.' },
  identifier: { max: 254, missing: 'Enter the whole number or address.' },
} as const;

/** The Find a member form: the value alone says nothing about what it is. */
export const searchFormSchema = z
  .object({
    by: z.enum(SEARCH_BY),
    identifierType: z.enum(IDENTIFIER_TYPES),
    value: z.string(),
  })
  .superRefine(({ by, identifierType, value }, context) => {
    const rule = RULES[by];
    // Counted as the platform counts them: characters, not UTF-16 units.
    const length = Array.from(value.trim()).length;
    const message =
      length < (by === 'name' ? MIN_NAME : 1)
        ? rule.missing
        : value.trim().length > rule.max
          ? `Use at most ${rule.max} characters.`
          : // Any number the platform would have stored, even one its country no longer issues.
            by === 'identifier' && identifierType === 'PHONE' && toE164(value) === null
            ? PHONE_INVALID
            : null;
    if (message) context.addIssue({ code: 'custom', path: ['value'], message });
  });

export type SearchFormValues = z.input<typeof searchFormSchema>;

/** `POST /api/v1/members/search`'s one criterion. */
export function searchBody({ by, identifierType, value }: SearchFormValues) {
  const sought = value.trim();
  switch (by) {
    case 'name':
      return { name: sought };
    case 'number':
      return { member_number: sought };
    case 'identifier':
      return { identifier: { identifier_type: identifierType, value: sought } };
  }
}
