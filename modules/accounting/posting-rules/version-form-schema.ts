import { z } from 'zod';
import { fromWireDate, toWireDate } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import { ACCOUNT_ROLES } from '../mapping-sets/account-roles';
import { isShare } from './leg-shape';
import type { RuleVersion } from './posting-rule-contract';
import { EVENT_CODE_PATTERN } from './posting-rule-query';

export const MAX_LEGS = 50;
const ROLE_VALUES: readonly string[] = ACCOUNT_ROLES.map((role) => role.value);

const DESCRIPTION_LONG = 'Keep the description to 1,000 characters.';
export const DATE_REQUIRED = 'Choose a date.';
const NO_LEGS = 'Add at least one leg.';

/** One leg as the form holds it. The kind decides which fields count; the others keep what was
 * typed, so switching back loses nothing. */
const legFormSchema = z
  .object({
    kind: z.enum(['AMOUNT', 'ROUNDING']),
    side: z.enum(['DEBIT', 'CREDIT']),
    target: z.enum(['ACCOUNT', 'ROLE']),
    accountId: z.string(),
    accountRole: z.string(),
    amountSource: z.string().trim(),
    percentage: z.string().trim(),
    isResidual: z.boolean(),
    settlesAtCarrying: z.boolean(),
    narrative: z.string().trim().max(200, 'Keep the narrative to 200 characters.'),
  })
  .superRefine((leg, ctx) => {
    const issue = (field: string, message: string) => {
      ctx.addIssue({ code: 'custom', path: [field], message });
    };
    if (
      (leg.kind === 'ROUNDING' || leg.target === 'ACCOUNT') &&
      !UUID_PATTERN.test(leg.accountId)
    ) {
      issue('accountId', 'Choose an account.');
    }
    if (leg.kind === 'ROUNDING') return;
    if (leg.target === 'ROLE' && !ROLE_VALUES.includes(leg.accountRole)) {
      issue('accountRole', 'Choose a role.');
    }
    if (leg.amountSource === '') issue('amountSource', 'Name the amount this leg uses.');
    else if (!EVENT_CODE_PATTERN.test(leg.amountSource)) {
      issue(
        'amountSource',
        'Use capital letters, digits and underscores, starting with a letter, e.g. PRINCIPAL.',
      );
    }
    if (!leg.isResidual && !isShare(leg.percentage)) {
      issue('percentage', 'Enter a share above 0 and up to 100, with at most 6 decimals.');
    }
  });

export type LegFormValues = z.infer<typeof legFormSchema>;

const legsSchema = z
  .array(legFormSchema)
  .min(1, NO_LEGS)
  .max(MAX_LEGS, 'A version can have at most 50 legs.')
  .superRefine((legs, ctx) => {
    const taken = new Set<string>();
    let rounding = false;
    legs.forEach((leg, index) => {
      if (leg.kind === 'ROUNDING') {
        if (rounding) {
          ctx.addIssue({
            code: 'custom',
            path: [index, 'kind'],
            message: 'A version can have only one rounding leg.',
          });
        }
        rounding = true;
        return;
      }
      if (!leg.isResidual) return;
      const key = `${leg.side} ${leg.amountSource}`;
      if (taken.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'isResidual'],
          message: `Another ${leg.side === 'DEBIT' ? 'debit' : 'credit'} leg already takes what is left of this amount.`,
        });
      }
      taken.add(key);
    });
  });

export const versionFormSchema = z.object({
  effectiveFrom: z.iso.date({ error: DATE_REQUIRED }),
  description: z.string().trim().max(1000, DESCRIPTION_LONG),
  legs: legsSchema,
});

export type VersionFormValues = z.infer<typeof versionFormSchema>;

/** The legs as the form sends them: JSON, checked again here by the same rules. */
export const legsJsonSchema = z
  .string()
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      ctx.addIssue({ code: 'custom', message: NO_LEGS });
      return z.NEVER;
    }
  })
  .pipe(legsSchema);

const blankAsNull = (value: string) => (value === '' ? null : value);

/** `legs` on the wire. The rounding leg names its account only: the platform refuses any other
 * field on it, and calls the flag `rounding` here though it answers `is_rounding`. */
export function legsBody(legs: readonly LegFormValues[]) {
  return legs.map((leg) => {
    const narrative = blankAsNull(leg.narrative);
    if (leg.kind === 'ROUNDING') return { rounding: true, account_id: leg.accountId, narrative };
    return {
      side: leg.side,
      ...(leg.target === 'ROLE'
        ? { account_role: leg.accountRole }
        : { account_id: leg.accountId }),
      amount_source: leg.amountSource,
      ...(leg.isResidual ? {} : { amount_percentage: leg.percentage }),
      is_residual: leg.isResidual,
      settles_at_carrying: leg.settlesAtCarrying,
      narrative,
    };
  });
}

export const versionBodySchema = {
  effectiveFrom: z.iso.date({ error: DATE_REQUIRED }).transform(toWireDate),
  description: z.string().trim().max(1000, DESCRIPTION_LONG).transform(blankAsNull),
  legs: legsJsonSchema.transform(legsBody),
};

export function blankLeg(side: 'DEBIT' | 'CREDIT'): LegFormValues {
  return {
    kind: 'AMOUNT',
    side,
    target: 'ACCOUNT',
    accountId: '',
    accountRole: '',
    amountSource: '',
    percentage: '100',
    isResidual: false,
    settlesAtCarrying: false,
    narrative: '',
  };
}

/** A stored version as the form holds it: to edit a draft, or to start the next version from. */
export function formValuesFromVersion(
  version: Pick<RuleVersion, 'effectiveFrom' | 'description' | 'legs'>,
): VersionFormValues {
  return {
    effectiveFrom: fromWireDate(version.effectiveFrom),
    description: version.description ?? '',
    legs: version.legs.map((leg) => ({
      kind: leg.isRounding ? 'ROUNDING' : 'AMOUNT',
      side: leg.side === 'CREDIT' ? 'CREDIT' : 'DEBIT',
      target: leg.accountRole === null ? 'ACCOUNT' : 'ROLE',
      accountId: leg.accountId ?? '',
      accountRole: leg.accountRole ?? '',
      amountSource: leg.amountSource ?? '',
      percentage: leg.isResidual ? '100' : leg.percentage,
      isResidual: leg.isResidual,
      settlesAtCarrying: leg.settlesAtCarrying,
      narrative: leg.narrative ?? '',
    })),
  };
}
