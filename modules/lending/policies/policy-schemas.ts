import { z } from 'zod';
import { compareAmounts } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { amountProblem, codeField, nameField } from '../products/loan-product-schemas';
import {
  FLAGS,
  REJECTIONS,
  SCOPES,
  STAGE_TYPES,
  type Policy,
  type Stage,
  type StageType,
} from './policy-contract';
import { decides, inOrder, stagesProblem, votes } from './policy-rules';

/** The approval rules' forms, read by the form and by its Server Action (`LoanPolicyRules`). */

export const STAGES_MAX = 40;
const MOST_IN_ORDER = 20;
const MOST_PEOPLE = 15;

const stageShape = {
  type: z
    .enum([...STAGE_TYPES, ''])
    .refine((type): boolean => type !== '', 'Choose what happens at this stage.'),
  sequence: z.string().trim(),
  above: z.string().trim(),
  upTo: z.string().trim(),
  flags: z.array(z.enum(FLAGS)),
  scope: z.enum(SCOPES, 'Choose where they may be.'),
  quorum: z.string().trim(),
  rejection: z.enum(REJECTIONS, 'Choose what a no does.'),
  override: z.boolean(),
};
export type StageFormValues = z.output<z.ZodObject<typeof stageShape>>;

const NEW_STAGE: StageFormValues = {
  type: '',
  sequence: '1',
  above: '',
  upTo: '',
  flags: [],
  scope: 'TENANT',
  quorum: '1',
  rejection: 'ANY_REJECTS',
  override: false,
};

/** A new stage comes after the others until somebody says otherwise. */
export const newStage = (
  stages: readonly Pick<StageFormValues, 'sequence'>[],
): StageFormValues => ({
  ...NEW_STAGE,
  sequence: String(
    Math.min(MOST_IN_ORDER, Math.max(0, ...stages.map(({ sequence }) => Number(sequence))) + 1),
  ),
});

const countProblem = (value: string, most: number) =>
  /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= most
    ? null
    : `Enter a whole number from 1 to ${most}.`;

/** One stage, on a small form of its own. */
export const stageFormSchema = (currencyCode: string) =>
  z.object(stageShape).superRefine((stage, context) => {
    const report = (path: keyof StageFormValues, message: string | null) => {
      if (message !== null) context.addIssue({ code: 'custom', path: [path], message });
    };
    report('sequence', countProblem(stage.sequence, MOST_IN_ORDER));
    report('quorum', countProblem(stage.quorum, MOST_PEOPLE));
    const above = stage.above === '' ? null : amountProblem(stage.above, currencyCode);
    const upTo = stage.upTo === '' ? null : amountProblem(stage.upTo, currencyCode);
    report('above', above);
    report('upTo', upTo);
    if (above === null && upTo === null && stage.above !== '' && stage.upTo !== '') {
      if (compareAmounts(stage.upTo, stage.above) !== 1) {
        report('upTo', 'Enter an amount higher than where this stage starts.');
      }
    }
  });

/** What a stage's fields say, without those its kind doesn't ask for. */
export const statedStage = (stage: StageFormValues): Stage => {
  const type = stage.type === '' ? 'RECOMMENDATION' : stage.type;
  return {
    sequence: Number(stage.sequence),
    type,
    above: stage.above === '' ? '0' : stage.above,
    upTo: stage.upTo === '' ? null : stage.upTo,
    flags: stage.flags,
    scope: stage.scope,
    quorum: Number(stage.quorum),
    rejection: stage.rejection,
    override: decides(type) && stage.override,
  };
};

export const policyFormSchema = (currencyCode: string) =>
  z.object({
    name: nameField('Enter a name for these rules.'),
    code: codeField('Enter a code for these rules.'),
    effectiveFrom: z.iso.date('Choose the start date.'),
    stages: z
      .array(stageFormSchema(currencyCode))
      .max(STAGES_MAX, `Keep it to ${STAGES_MAX} stages.`)
      .superRefine((stages, context) => {
        // A stage with something wrong is named first: its amounts can't be compared yet.
        if (!stages.every((stage) => stageFormSchema(currencyCode).safeParse(stage).success))
          return;
        const message = stagesProblem(stages.map(statedStage));
        if (message !== null) context.addIssue({ code: 'custom', message });
      }),
  });
export type PolicyFormValues = z.output<ReturnType<typeof policyFormSchema>>;

/** The form of a first version, or of the next one from the version it follows. */
export const policyDefaults = (from: Policy | null): PolicyFormValues => ({
  name: from?.name ?? '',
  code: from?.code ?? '',
  effectiveFrom: '',
  stages: inOrder(from?.stages ?? []).map(({ stage }) => ({
    ...stage,
    sequence: String(stage.sequence),
    above: compareAmounts(stage.above, '0') === 1 ? stage.above : '',
    upTo: stage.upTo ?? '',
    quorum: String(stage.quorum),
  })),
});

export const policyBody = ({ name, code, effectiveFrom, stages }: PolicyFormValues) => ({
  code,
  name,
  effective_from: toWireDate(effectiveFrom),
  stages: inOrder(stages.map(statedStage)).map(({ stage }) => ({
    sequence: stage.sequence,
    stage_type: stage.type,
    band_from: stage.above,
    ...(stage.upTo === null ? {} : { band_to: stage.upTo }),
    flags: stage.flags,
    scope: stage.scope,
    quorum: stage.quorum,
    rejection_rule: stage.rejection,
    may_override_appraisal: stage.override,
  })),
});

/** What changes with the kind of a stage: a committee and the board sit for the whole institution. */
export const changesOf = (type: StageType): Partial<StageFormValues> => ({
  ...(votes(type) ? { scope: 'TENANT' } : { rejection: 'ANY_REJECTS' }),
  ...(decides(type) ? {} : { override: false }),
});

export const tryFormSchema = (currencyCode: string) =>
  z.object({
    amount: z
      .string()
      .trim()
      .superRefine((value, context) => {
        const message = amountProblem(value, currencyCode);
        if (message !== null) context.addIssue({ code: 'custom', message });
      }),
    kinds: z.array(z.enum(FLAGS)),
  });
export type TryFormValues = z.output<ReturnType<typeof tryFormSchema>>;
