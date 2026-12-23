import { z } from 'zod';
import {
  compareAmounts,
  convertAmount,
  currencyFractionDigits,
  fractionDigitsOf,
  isPositiveAmount,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { UUID_PATTERN } from '@/lib/api/wire';
import { EVENT_CODE_PATTERN } from './posting-rule-query';
import { ruleFields } from './rule-form-schema';

/** One sample amount. The platform calls it a fact: the event supplies it, a leg draws on it. */
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const RATE = /^\d{1,10}(\.\d{1,10})?$/;

const factFormSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      EVENT_CODE_PATTERN,
      'Use up to 64 capital letters, digits and underscores, starting with a letter.',
    ),
  amount: z.string().trim(),
  currencyCode: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/, 'Use a three-letter currency code, e.g. KES.'),
  rate: z.string().trim(),
  positionReference: z.string().trim().max(200, 'Keep the reference to 200 characters.'),
});

export type FactFormValues = z.infer<typeof factFormSchema>;

function checkFact(
  fact: FactFormValues,
  functionalCurrency: string | null,
  issue: (field: keyof FactFormValues, message: string) => void,
): void {
  if (!AMOUNT.test(fact.amount) || !isPositiveAmount(fact.amount)) {
    issue('amount', 'Enter an amount above zero, e.g. 1000.00.');
  } else if (
    /^[A-Z]{3}$/.test(fact.currencyCode) &&
    fractionDigitsOf(trimTrailingZeros(fact.amount)) > currencyFractionDigits(fact.currencyCode)
  ) {
    issue('amount', `This has more decimals than ${fact.currencyCode} uses.`);
  }
  // The own currency has no rate: its field is hidden and what was typed in it isn't sent.
  if (fact.currencyCode === functionalCurrency) return;
  const foreign = functionalCurrency !== null;
  if (fact.rate === '') {
    if (foreign)
      issue('rate', `Enter how many ${functionalCurrency} one ${fact.currencyCode} is worth.`);
  } else if (!RATE.test(fact.rate) || !isPositiveAmount(fact.rate)) {
    issue('rate', 'Enter a rate above zero with at most 10 decimals, e.g. 129.50.');
  }
}

/** The sample-amount form. `functionalCurrency` is the organisation's, `null` when unknown: then a
 * rate is never demanded here and the platform decides. */
export function factsFormSchema(functionalCurrency: string | null) {
  return z.object({
    mappingSetId: z.string().regex(UUID_PATTERN).or(z.literal('')),
    facts: z
      .array(factFormSchema)
      .min(1)
      .max(50)
      .superRefine((facts, ctx) => {
        facts.forEach((fact, index) => {
          checkFact(fact, functionalCurrency, (field, message) => {
            ctx.addIssue({ code: 'custom', path: [index, field], message });
          });
        });
      }),
  });
}

export type FactsFormValues = z.infer<ReturnType<typeof factsFormSchema>>;

export const POSTING_DATE_REQUIRED = 'Choose the posting date.';

/** The dry run's form: the event and the date as well, because the platform picks the rule. */
export function dryRunFormSchema(functionalCurrency: string | null) {
  return factsFormSchema(functionalCurrency).extend({
    eventCode: ruleFields.eventCode,
    productClass: ruleFields.productClass,
    postingDate: z.iso.date({ error: POSTING_DATE_REQUIRED }),
  });
}

export type DryRunFormValues = z.infer<ReturnType<typeof dryRunFormSchema>>;

const blankAsNull = (value: string) => (value === '' ? null : value);

/** The facts as a form sends them: JSON, checked again, then the wire shape. */
export const factsJsonSchema = z
  .string()
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Enter the sample amounts.' });
      return z.NEVER;
    }
  })
  .pipe(factsFormSchema(null).shape.facts)
  .transform((facts) =>
    facts.map((fact) => ({
      code: fact.code,
      amount: fact.amount,
      currency_code: fact.currencyCode,
      position_reference: blankAsNull(fact.positionReference),
      functional_per_unit_rate: blankAsNull(fact.rate),
    })),
  );

/** What a foreign sample amount is worth in the functional currency; '' until both are numbers. */
export function factValue(fact: FactFormValues, functionalCurrency: string): string {
  if (!AMOUNT.test(fact.amount) || !RATE.test(fact.rate)) return '';
  if (compareAmounts(fact.amount, '0') === 0 || !isPositiveAmount(fact.rate)) return '';
  return convertAmount(fact.amount, fact.rate, functionalCurrency);
}
