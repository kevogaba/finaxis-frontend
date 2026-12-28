'use server';

import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { explain } from '@/lib/api/explain-action-result';
import { isoToBusinessDate } from '@/lib/business-date';
import { explainProposal, formValues, refusedEntry } from '../applications/draft-input';
import { employmentFormSchema, employmentsWire } from '../applications/employment-schema';
import { identifierWire, takesExpiry } from '../applications/identity-schema';
import {
  isKnownKind,
  NOMINEE_PARTS,
  partyWire,
  relatedPartiesDefaults,
  relatedPartiesFormSchema,
  withoutHidden,
} from '../applications/related-parties-schema';
import {
  explainEmployer,
  explainEmployment,
  explainIdentifier,
  explainParty,
  explainRelatedParties,
} from '../applications/sets-explained';
import {
  getMemberEmployments,
  getMemberIdentifiers,
  getMemberRelatedParties,
} from '../record/member-record-service';
import { proposeChange } from './propose-change';
import {
  identifierChangeSchema,
  identifierRemovalSchema,
  removalSchema,
  setChangeInput,
  type IdentifierChangeValues,
} from './set-change-schemas';

const input = <S extends z.ZodType>(schema: S) =>
  setChangeInput.extend({ values: z.string() }).transform((sent, context) => ({
    ...sent,
    values: formValues(schema)(sent, context),
  }));

const refuse = (code: string) => new BackendApiError(422, { code, requestId: null });

/** The set as it was on the page. */
function requireVersion(set: { rowVersion: number }, sent: { rowVersion: number }): void {
  if (set.rowVersion !== sent.rowVersion) throw refuse('member.stale');
}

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
      const expiresOn = takesExpiry(values.type) ? isoToBusinessDate(values.expiresOn ?? '') : null;
      const stated =
        values.value === undefined ? [] : [identifierWire(values.type, values.value, expiresOn)];
      types = [
        ...stated.map(({ identifier_type: type }) => type),
        ...others.map(({ type }) => type),
      ];
      return await proposeChange(sent, {
        identifiers: stated,
        kept_identifier_ids: others.map(({ id }) => id),
      });
    },
  );
  const place = refusedEntry(result, 'identifiers');
  const own = !formData.has('removes') && place === 0;
  return explainProposal(
    formData,
    explainIdentifier(result, types[place ?? -1], own ? 'value' : null),
  );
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
      const { values, entryId, removes } = sent;
      const removesNumber = values.removesPayrollNumber === true;
      const stated = removes
        ? []
        : employmentsWire({
            ...values,
            ...(removesNumber && { payrollNumber: '' }),
            others: [],
          });
      return await proposeChange(sent, {
        employments: entryId === undefined ? stated : [],
        // Named by its id, so a payroll number left blank stays as it is held.
        ...(entryId !== undefined &&
          !removes && {
            amended_employments: stated.map((employment) => ({
              employment_id: entryId,
              employment,
              ...(removesNumber && { remove_payroll_number: true }),
            })),
          }),
        kept_employment_ids: set.employments.flatMap(({ id }) => (id === entryId ? [] : [id])),
      });
    },
  );
  return explainProposal(
    formData,
    explainEmployer(explainEmployment(result), !formData.has('entryId')),
  );
}

/** -1 when somebody is taken off. */
const ownSchema = z.coerce.number().int().min(-1).max(20).catch(-1);
const partSchema = z.enum(['person', 'share']).optional().catch(undefined);

/**
 * Adds, changes or takes off one next of kin, nominee or beneficiary of an admitted member. Only what
 * the form showed is taken from it. Who changes is named by id, so what is hidden of them stays, and
 * everybody else is kept as they are.
 */
export async function proposeParty(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const own = ownSchema.parse(formData.get('own') ?? undefined);
  const part = partSchema.parse(formData.get('part') ?? undefined);
  const removes = formData.has('removes');
  let names: readonly string[] = [];
  const result = await runServerAction(
    input(
      relatedPartiesFormSchema(
        null,
        own,
        undefined,
        part,
        formData.has('shares'),
        formData.has('entryId') ? 'unread' : undefined,
      ),
    ),
    formData,
    async (sent) => {
      const set = await getMemberRelatedParties(sent.memberId);
      requireVersion(set, sent);
      const { entryId, values } = sent;
      const staying = set.parties.filter(({ id }) => !(removes && id === entryId));
      const recorded = staying.filter(({ kind }) => isKnownKind(kind));
      const stored = relatedPartiesDefaults(recorded).parties.map(withoutHidden);
      const mine = removes ? undefined : values.parties[own];
      const added = entryId === undefined ? mine : undefined;
      if (
        values.parties.length !== stored.length + (added ? 1 : 0) ||
        (mine && !added && recorded[own]?.id !== entryId)
      ) {
        throw refuse('member.stale');
      }
      const amended = stored.flatMap((party, index) => {
        const typed = values.parties[index];
        const id = recorded[index]?.id;
        if (!typed || !id) return [];
        const share = sent.shares && party.kind === 'NOMINEE' ? typed.share : party.share;
        if (typed !== mine)
          return share === party.share ? [] : [{ id, party: { ...party, share } }];
        const shown = part
          ? Object.fromEntries(NOMINEE_PARTS[part].map((field) => [field, typed[field]]))
          : typed;
        return [{ id, party: { ...party, ...shown, kind: party.kind, share } }];
      });
      // The page's own person first: a refusal says who by their place.
      amended.sort((a, b) => Number(b.id === entryId) - Number(a.id === entryId));
      const kept = staying.filter(({ id }) => !amended.some((each) => each.id === id));
      names = [...(added ? [added] : []), ...amended.map(({ party }) => party), ...kept].map(
        ({ fullName }) => fullName,
      );
      return await proposeChange(sent, {
        related_parties: added ? [partyWire(added)] : [],
        amended_related_parties: amended.map(({ id, party }) => ({
          related_party_id: id,
          party: partyWire(party),
        })),
        kept_related_party_ids: kept.map(({ id }) => id),
      });
    },
  );
  return explainProposal(
    formData,
    explain(
      explainParty(
        explainRelatedParties(result),
        names,
        removes ? undefined : 0,
        'propose this',
        own,
      ),
      'member.allocation_exceeded',
      "The nominees' shares come to more than 100.00%. Nothing was proposed.",
    ),
  );
}
