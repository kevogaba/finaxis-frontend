'use server';

import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { explain } from '@/lib/api/explain-action-result';
import { isoToBusinessDate } from '@/lib/business-date';
import {
  explainAll,
  explainProposal,
  formValues,
  refusedEntry,
  type Explained,
} from '../applications/draft-input';
import {
  employmentFormSchema,
  employmentsWire,
  storedEmploymentsWire,
} from '../applications/employment-schema';
import { identifierWire, takesExpiry } from '../applications/identity-schema';
import {
  isKnownKind,
  NOMINEE_PARTS,
  relatedPartiesDefaults,
  relatedPartiesFormSchema,
  relatedPartiesWire,
} from '../applications/related-parties-schema';
import {
  explainEmployer,
  explainEmployment,
  explainIdentifier,
  explainParty,
  explainRelatedParties,
} from '../applications/sets-explained';
import type { RelatedParty } from '../record/member-record-contract';
import {
  getMemberEmployments,
  getMemberIdentifiers,
  getMemberRelatedParties,
} from '../record/member-record-service';
import {
  asKept,
  keptEmployments,
  keptIdentifiers,
  keptOf,
  keptParties,
  PARTY_HIDDEN_FIELDS,
  type KeptValue,
} from './kept';
import { proposeChange } from './propose-change';
import {
  identifierChangeSchema,
  identifierRemovalSchema,
  removalSchema,
  setChangeInput,
  type IdentifierChangeValues,
} from './set-change-schemas';

const KEPT_MISSING = 'member.kept_missing';
const SET_EXPLAINED: readonly Explained[] = [
  [
    KEPT_MISSING,
    'Every hidden value that stays has to be typed again as it is on record. Nothing was proposed.',
  ],
];

const input = <S extends z.ZodType>(schema: S) =>
  setChangeInput.extend({ values: z.string() }).transform((sent, context) => ({
    ...sent,
    values: formValues(schema)(sent, context),
  }));

const refuse = (code: string) => new BackendApiError(422, { code, requestId: null });

/** The set as it was on the page: the hidden values were typed against its masks. */
function requireVersion(set: { rowVersion: number }, sent: { rowVersion: number }): void {
  if (set.rowVersion !== sent.rowVersion) throw refuse('member.stale');
}

/** Each hidden value as it was typed again. A mask is never proposed as if it were the value. */
function requireKept(list: readonly KeptValue[], typed: readonly string[] = []): string[] {
  return list.map((hidden, index) => {
    const text = typed[index] ?? '';
    const value = text.includes('*') ? null : asKept(hidden, text);
    if (value === null) throw refuse(KEPT_MISSING);
    return value;
  });
}

const explained = (formData: FormData, result: ActionResult): ActionResult =>
  explainAll(explainProposal(formData, result), SET_EXPLAINED);

/** Adds, changes or takes off one number or contact of an admitted member. */
export async function proposeIdentifier(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let types: readonly (string | undefined)[] = [];
  const result = await runServerAction(
    input(formData.has('removes') ? identifierRemovalSchema : identifierChangeSchema),
    formData,
    async (sent) => {
      const set = await getMemberIdentifiers(sent.memberId);
      requireVersion(set, sent);
      const values: Pick<IdentifierChangeValues, 'type'> & Partial<IdentifierChangeValues> =
        sent.values;
      const others = set.identifiers.filter(({ type }) => type !== values.type);
      const kept = requireKept(keptIdentifiers(set.identifiers, values.type), values.kept);
      const identifiers = others.map(({ type, expiresOn }, index) =>
        identifierWire(type, kept[index] ?? '', expiresOn),
      );
      if (values.value !== undefined) {
        const expiresOn = takesExpiry(values.type)
          ? isoToBusinessDate(values.expiresOn ?? '')
          : null;
        identifiers.push(identifierWire(values.type, values.value, expiresOn));
      }
      types = identifiers.map(({ identifier_type: type }) => type);
      return await proposeChange(sent, { identifiers });
    },
  );
  const place = refusedEntry(result, 'identifiers');
  const own = !formData.has('removes') && place === types.length - 1;
  return explained(formData, explainIdentifier(result, types[place ?? -1], own ? 'value' : null));
}

/** Adds, changes or takes off one employment of an admitted member. */
export async function proposeEmployment(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    // Taking one off sends none of an employment's own fields.
    input(
      formData.has('removes')
        ? (removalSchema as unknown as typeof employmentFormSchema)
        : employmentFormSchema,
    ),
    formData,
    async (sent) => {
      const set = await getMemberEmployments(sent.memberId);
      requireVersion(set, sent);
      const { values, entryId } = sent;
      const list = keptEmployments(set.employments, entryId);
      const kept = requireKept(list, values.kept);
      const stored = set.employments.map((employment) => ({
        ...employment,
        payrollNumber: keptOf(list, kept, employment.id, 'payrollNumber') ?? null,
      }));
      const others = storedEmploymentsWire(stored, entryId);
      return await proposeChange(sent, {
        employments: sent.removes ? others : employmentsWire({ ...values, others }),
      });
    },
  );
  return explained(formData, explainEmployer(explainEmployment(result), !formData.has('entryId')));
}

/** -1 when somebody is taken off. */
const ownSchema = z.coerce.number().int().min(-1).max(20).catch(-1);
const partSchema = z.enum(['person', 'share']).optional().catch(undefined);

/** Adds, changes or takes off one next of kin, nominee or beneficiary of an admitted member. Only
 * what the form showed is taken from it: the rest is as recorded. */
export async function proposeParty(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const own = ownSchema.parse(formData.get('own') ?? undefined);
  const part = partSchema.parse(formData.get('part') ?? undefined);
  const removes = formData.has('removes');
  let names: readonly string[] = [];
  const result = await runServerAction(
    input(relatedPartiesFormSchema(null, own, undefined, part, formData.has('shares'))),
    formData,
    async (sent) => {
      const set = await getMemberRelatedParties(sent.memberId);
      requireVersion(set, sent);
      const { entryId, values } = sent;
      const staying = set.parties.filter(({ id }) => !(removes && id === entryId));
      const shown: readonly string[] = part ? NOMINEE_PARTS[part] : PARTY_HIDDEN_FIELDS;
      const list = keptParties(staying, removes ? undefined : entryId, shown);
      const kept = requireKept(list, values.kept);
      const whole = staying.map((party): RelatedParty => ({
        ...party,
        ...Object.fromEntries(
          PARTY_HIDDEN_FIELDS.map((field) => [field, keptOf(list, kept, party.id, field) ?? null]),
        ),
      }));
      const recorded = relatedPartiesDefaults(whole).parties;
      const mine = removes ? undefined : values.parties[own];
      const adding = mine !== undefined && entryId === undefined;
      const place = whole
        .filter(({ kind }) => isKnownKind(kind))
        .findIndex(({ id }) => id === entryId);
      if (
        values.parties.length !== recorded.length + (adding ? 1 : 0) ||
        (!adding && mine !== undefined && place !== own)
      ) {
        throw refuse('member.stale');
      }
      const parties = values.parties.map((typed, index) => {
        const stored = recorded[index];
        if (!stored) return typed;
        const share = sent.shares && stored.kind === 'NOMINEE' ? typed.share : stored.share;
        if (typed !== mine) return { ...stored, share };
        if (part === undefined) return { ...typed, kind: stored.kind, share };
        const from = Object.fromEntries(NOMINEE_PARTS[part].map((field) => [field, typed[field]]));
        return { ...stored, ...from, share };
      });
      names = parties.map(({ fullName }) => fullName);
      return await proposeChange(sent, { related_parties: relatedPartiesWire({ parties }, whole) });
    },
  );
  return explained(
    formData,
    explain(
      explainParty(explainRelatedParties(result), names, own, 'propose this'),
      'member.allocation_exceeded',
      "The nominees' shares come to more than 100.00%. Nothing was proposed.",
    ),
  );
}
