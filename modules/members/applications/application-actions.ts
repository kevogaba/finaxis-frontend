'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPatch, apiPost, apiPostFile, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { BackendApiError } from '@/auth/backend-api';
import { explain } from '@/lib/api/explain-action-result';
import { PHONE_INVALID } from '@/lib/phone';
import { changeHref } from '../changes/change-query';
import { statedSections } from '../changes/propose';
import {
  getMember,
  getMemberEmployments,
  getMemberIdentifiers,
  getMemberRelatedParties,
  getMemberSignatories,
} from '../record/member-record-service';
import {
  addressesFormSchema,
  addressesWire,
  entityFormSchema,
  personalFormSchema,
  personWire,
  startFormSchema,
  storedAddressesWire,
  storedNamesWire,
} from './application-schemas';
import {
  draftInput,
  explainAll,
  explainDraft,
  explainProposal,
  explainStart,
  explainWithoutMembership,
  refusedEntry,
  removeEmploymentInput,
  removePartyInput,
  removeDocumentInput,
  removeSignatoryInput,
  startInput,
  type Explained,
} from './draft-input';
import { employmentFormSchema, employmentsWire, storedEmploymentsWire } from './employment-schema';
import { identityFieldOf, identityFormSchema, identityWire } from './identity-schema';
import {
  relatedPartiesDefaults,
  relatedPartiesFormSchema,
  relatedPartiesWire,
} from './related-parties-schema';

import {
  mandateFormSchema,
  signatoriesWire,
  signatoryFormSchema,
  storedSignatoriesWire,
  type SignatoryWire,
} from './signatories-schema';

import {
  documentDetailsSchema,
  documentDetailsWire,
  documentFile,
  documentUploadSchema,
  uploadPath,
} from './documents-schema';
import { DOCUMENTS_EXPLAINED } from './documents-explained';

const startedSchema = z.object({ id: uuidSchema });

/** Starts an application (`POST /members`): the caller becomes its author. */
export async function startApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainStart(
    await runServerAction(startInput(startFormSchema), formData, async (input) => {
      const { memberType, firstName, middleName, lastName, name, homeBranchId, preferredLanguage } =
        input.values;
      const started = startedSchema.parse(
        await apiPost(
          '/api/v1/members',
          {
            member_type: memberType,
            home_branch_id: homeBranchId,
            ...(preferredLanguage ? { preferred_language: preferredLanguage } : {}),
            ...(memberType === 'INDIVIDUAL'
              ? {
                  person: {
                    first_name: firstName,
                    ...(middleName ? { middle_name: middleName } : {}),
                    last_name: lastName,
                  },
                }
              : { name }),
          },
          input.idempotencyKey,
        ),
      );
      redirect(`/members/${started.id}`);
    }),
  );
}

/** The same save for a member already admitted: a change, which a second person approves. It always
 * has room for files, because only its proposer can add them and only until it is decided. */
async function propose(
  input: { idempotencyKey: string; memberId: string; rowVersion: number },
  body: Readonly<Record<string, unknown>>,
): Promise<never> {
  const sections = statedSections(await getMember(input.memberId), body);
  // The platform would refuse it, and record the try as a guess at a hidden value.
  if (Object.keys(sections).length === 0) {
    throw new BackendApiError(422, { code: 'member.change_empty', requestId: null });
  }
  const { id } = startedSchema.parse(
    await apiPost(
      `/api/v1/members/${input.memberId}/changes`,
      { row_version: input.rowVersion, ...sections, documents: true },
      input.idempotencyKey,
    ),
  );
  refresh();
  redirect(changeHref(input.memberId, id));
}

/**
 * `PUT /members/{id}` replaces the person and the addresses together, so each form reads the member
 * again and returns the half it does not hold. The version sent is the one the page was opened on:
 * a change made since is refused, and a retry repeats its first request exactly.
 */
async function amend(
  input: { idempotencyKey: string; memberId: string; rowVersion: number; proposes: boolean },
  body: Record<string, unknown>,
  section: '' | '/identifiers' | '/related-parties' | '/employments' | '/signatories' = '',
  /** The record's tab that shows what was saved; the Overview without one. */
  tab: '' | '/addresses' | '/related-parties' | '/employment' | '/signatories' = '',
): Promise<never> {
  if (input.proposes) return await propose(input, body);
  await apiPut(
    `/api/v1/members/${input.memberId}${section}`,
    { row_version: input.rowVersion, ...body },
    input.idempotencyKey,
  );
  // Before the redirect, as updateBranch does: the record's header shows the new name.
  refresh();
  redirect(`/members/${input.memberId}${tab}`);
}

/** The person, the home branch and the language: two pages show a part each and send them all. */
const savePerson = (formData: FormData): Promise<ActionResult> =>
  runServerAction(draftInput(personalFormSchema), formData, async (input) => {
    const member = await getMember(input.memberId);
    const { homeBranchId, preferredLanguage } = input.values;
    return await amend(input, {
      home_branch_id: homeBranchId,
      ...(preferredLanguage ? { preferred_language: preferredLanguage } : {}),
      person: personWire(input.values),
      addresses: storedAddressesWire(member),
    });
  });

export async function saveNameAndMembership(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainProposal(formData, explainDraft(await savePerson(formData)));
}

/** The same for a joint, group or corporate member, who has one name. */
export async function saveEntityName(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainProposal(
    formData,
    explainDraft(
      await runServerAction(draftInput(entityFormSchema), formData, async (input) => {
        const { name, homeBranchId, preferredLanguage } = input.values;
        return await amend(input, {
          home_branch_id: homeBranchId,
          ...(preferredLanguage ? { preferred_language: preferredLanguage } : {}),
          name,
          addresses: storedAddressesWire(await getMember(input.memberId)),
        });
      }),
    ),
  );
}

export async function savePersonalDetails(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainProposal(formData, explainWithoutMembership(await savePerson(formData)));
}

export async function saveAddresses(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainProposal(
    formData,
    explainWithoutMembership(
      await runServerAction(draftInput(addressesFormSchema), formData, async (input) => {
        const member = await getMember(input.memberId);
        return await amend(
          input,
          {
            home_branch_id: member.homeBranchId,
            preferred_language: member.preferredLanguage,
            ...storedNamesWire(member),
            addresses: addressesWire(input.values, member),
          },
          '',
          '/addresses',
        );
      }),
    ),
  );
}

const NOT_ACCEPTED = 'Check this number and enter it again.';
const IDENTIFIER_IN_A_SENTENCE: Partial<Record<string, string>> = {
  REGISTRATION_NUMBER: 'registration number',
  NATIONAL_ID: 'national ID',
  PASSPORT: 'passport number',
  TAX_ID: 'tax number',
  PHONE: 'phone number',
  EMAIL: 'email address',
};

/** `PUT /members/{id}/identifiers` replaces the whole set, and a refusal names the entry. */
export async function saveIdentity(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let types: readonly (string | undefined)[] = [];
  const result = explainDraft(
    await runServerAction(draftInput(identityFormSchema), formData, async (input) => {
      const { identifiers } = await getMemberIdentifiers(input.memberId);
      const wire = identityWire(input.values, identifiers);
      types = wire.map(({ identifier_type: type }) => type);
      return await amend(input, { identifiers: wire }, '/identifiers');
    }),
  );
  const type = types[refusedEntry(result, 'identifiers') ?? -1];
  if (type === undefined) {
    return explain(
      result,
      'member.identifier_invalid',
      "One of these wasn't accepted. Nothing was saved. Check them and try again.",
    );
  }
  const field = identityFieldOf(type);
  return explain(
    result,
    'member.identifier_invalid',
    `The ${IDENTIFIER_IN_A_SENTENCE[type] ?? 'number'} wasn't accepted. Nothing was saved.`,
    field ? { [field]: field === 'phone' ? PHONE_INVALID : NOT_ACCEPTED } : {},
  );
}

/** Only the platform knows the business date a nominee's age is measured at when a save arrives. */
const explainRelatedParties = (result: ActionResult): ActionResult =>
  explain(
    explain(
      explainDraft(result),
      'member.guardian_required',
      "A nominee is under 18, so a guardian is needed. Nothing was saved. Add the guardian's name and contact.",
    ),
    'member.business_date_missing',
    "The institution has no business date yet, so a nominee's age can't be checked. Nothing was saved. Ask your administrator to open the business date.",
  );

const PARTY_REFUSED: Partial<Record<string, readonly [field: string, message: string]>> = {
  'member.guardian_required': ['guardianName', "Enter the guardian's name."],
  'member.identification_invalid': [
    'identificationNumber',
    'Check this number and enter it again.',
  ],
  'member.allocation_invalid': [
    'share',
    'Use a share from 0.01 to 100, with at most two decimals.',
  ],
};

/** A refusal about one person: at their field when the page shows them, by their name when it is
 * somebody recorded earlier, whom the page can't correct. `undo` is what to do after that. */
function explainParty(
  result: ActionResult,
  names: readonly string[],
  own: number | undefined,
  undo: string,
): ActionResult {
  const place = refusedEntry(result, 'related_parties');
  const name = names[place ?? -1];
  if (result.ok || place === null || name === undefined) return result;
  const minor = result.code === 'member.guardian_required';
  if (place !== own) {
    return {
      ...result,
      formError: minor
        ? `${name} is under 18 now, so they need a guardian first. Nothing was saved. Go back to the list, add their guardian, then ${undo} again.`
        : `${name}'s details have to be corrected first. Nothing was saved. Go back to the list, open them, then ${undo} again.`,
    };
  }
  const refused = PARTY_REFUSED[result.code ?? ''];
  return {
    ...result,
    ...(minor && {
      formError:
        "This nominee is under 18, so a guardian is needed. Nothing was saved. Add the guardian's name and contact.",
    }),
    fieldErrors: refused
      ? { ...result.fieldErrors, [`parties.${String(place)}.${refused[0]}`]: refused[1] }
      : result.fieldErrors,
  };
}

/** The place of the person a form shows among everybody it sends. */
const ownSchema = z
  .string()
  .regex(/^\d{1,2}$/)
  .transform(Number);

const partSchema = z.enum(['person', 'share']);

/** `PUT /members/{id}/related-parties` replaces everybody. The form checks the one person it
 * shows, or the one part of them, and so does this: the rest is as stored, and the platform's to
 * judge. */
export async function saveRelatedParties(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const own = ownSchema.safeParse(formData.get('own'));
  const part = partSchema.safeParse(formData.get('part'));
  let names: readonly string[] = [];
  const result = await runServerAction(
    draftInput(relatedPartiesFormSchema(null, own.data, undefined, part.data)),
    formData,
    async (input) => {
      const { parties } = await getMemberRelatedParties(input.memberId);
      names = input.values.parties.map(({ fullName }) => fullName);
      return await amend(
        input,
        { related_parties: relatedPartiesWire(input.values, parties) },
        '/related-parties',
        '/related-parties',
      );
    },
  );
  return explainParty(explainRelatedParties(result), names, own.data, 'add this');
}

/** Takes one person out of the set, which the platform replaces whole. Read again rather than sent by
 * the page: a retry finds them gone already and repeats the same request. */
export async function removeRelatedParty(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let names: readonly string[] = [];
  const result = await runServerAction(removePartyInput, formData, async (input) => {
    const { parties } = await getMemberRelatedParties(input.memberId);
    const kept = parties.filter(({ id }) => id !== input.partyId);
    names = kept.map(({ fullName }) => fullName);
    await apiPut(
      `/api/v1/members/${input.memberId}/related-parties`,
      {
        row_version: input.rowVersion,
        related_parties: relatedPartiesWire(relatedPartiesDefaults(kept), kept),
      },
      input.idempotencyKey,
    );
  });
  return explain(
    explainParty(explainRelatedParties(result), names, undefined, 'remove this person'),
    'member.stale',
    'This application changed after you opened this page. Nobody was removed. Close this and reload the page.',
  );
}

const PAYROLL_TAKEN = 'Another member or application has this payroll number with the employer.';

/** A refusal names the employment, and it is always the page's own: the others are as stored. */
const EMPLOYMENT_EXPLAINED: readonly Explained[] = [
  [
    'member.employment_periods_overlap',
    "Two employments with one employer can't share a day. Nothing was saved.",
    { fromDate: 'Another employment with this employer includes some of these days.' },
  ],
  [
    'member.payroll_number_duplicate',
    `${PAYROLL_TAKEN} Nothing was saved.`,
    { payrollNumber: PAYROLL_TAKEN },
  ],
  [
    'member.employment_not_allowed',
    "Only an individual member has employments, so this can't be saved.",
  ],
];

/** `PUT /members/{id}/employments` replaces them all: the page sends the others as it read them, so
 * a retry repeats its first request exactly. */
export async function saveEmployment(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(
    draftInput(employmentFormSchema),
    formData,
    async (input) =>
      await amend(
        input,
        { employments: employmentsWire(input.values) },
        '/employments',
        '/employment',
      ),
  );
  return explainAll(explainDraft(result), EMPLOYMENT_EXPLAINED);
}

/** Takes one employment out. Read again, as `removeRelatedParty` does. */
export async function removeEmployment(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(removeEmploymentInput, formData, async (input) => {
    const { employments } = await getMemberEmployments(input.memberId);
    await apiPut(
      `/api/v1/members/${input.memberId}/employments`,
      {
        row_version: input.rowVersion,
        employments: storedEmploymentsWire(employments, input.employmentId),
      },
      input.idempotencyKey,
    );
  });
  return explain(
    explainDraft(result),
    'member.stale',
    'This application changed after you opened this page. Nothing was removed. Close this and reload the page.',
  );
}

const SIGNATORIES_EXPLAINED: readonly Explained[] = [
  [
    'member.signatory_not_eligible',
    'One of the signatories can no longer sign for others, because their record was erased or is not a person’s. Choose somebody else, or remove them first.',
  ],
  [
    'member.signatory_repeated',
    'Nobody can sign twice.',
    { memberId: 'This person is already a signatory. Choose somebody else.' },
  ],
  ['member.text_blank', 'The role is missing.', { role: 'Enter their role.' }],
];

const NOT_ELIGIBLE = 'member.signatory_not_eligible';

/** Who can't sign: the person just chosen, at their field, or one recorded earlier, by their role. */
function explainSignatories(
  result: ActionResult,
  others: readonly SignatoryWire[],
  chosen: boolean,
): ActionResult {
  const explained = explainAll(explainDraft(result), SIGNATORIES_EXPLAINED);
  const place = refusedEntry(result, 'signatories');
  if (place === null) return explained;
  if (chosen && place === others.length) {
    return explain(
      explained,
      NOT_ELIGIBLE,
      "This person can't sign for others. Nothing was saved.",
      {
        memberId: 'Their record was erased or is not a person’s. Choose somebody else.',
      },
    );
  }
  const role = others[place]?.role;
  return role === undefined
    ? explained
    : explain(
        explained,
        NOT_ELIGIBLE,
        `The signatory recorded as ${role} can no longer sign for others, because their record was erased or is not a person’s. Nothing was saved. Remove them first.`,
      );
}

/** Everybody who signs for a draft and its rule, with one of them added or changed. */
export async function saveSignatory(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let others: readonly SignatoryWire[] = [];
  const result = await runServerAction(draftInput(signatoryFormSchema), formData, async (input) => {
    ({ others } = input.values);
    return await amend(input, signatoriesWire(input.values), '/signatories', '/signatories');
  });
  return explainProposal(formData, explainSignatories(result, others, true));
}

/** The rule alone, with everybody as the page read them. */
export async function saveMandateRule(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let others: readonly SignatoryWire[] = [];
  const result = await runServerAction(draftInput(mandateFormSchema), formData, async (input) => {
    ({ others } = input.values);
    return await amend(
      input,
      { mandate_rule: input.values.mandateRule, signatories: others },
      '/signatories',
      '/signatories',
    );
  });
  return explainProposal(formData, explainSignatories(result, others, false));
}

/** Takes one signatory out. Read again, as `removeRelatedParty` does. */
export async function removeSignatory(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  let others: readonly SignatoryWire[] = [];
  const result = await runServerAction(removeSignatoryInput, formData, async (input) => {
    const { mandateRule, signatories } = await getMemberSignatories(input.memberId);
    others = storedSignatoriesWire(signatories, input.signatoryId);
    const body = { mandate_rule: mandateRule, signatories: others };
    if (input.proposes) return await propose(input, body);
    await apiPut(
      `/api/v1/members/${input.memberId}/signatories`,
      { row_version: input.rowVersion, ...body },
      input.idempotencyKey,
    );
  });
  return explainProposal(
    formData,
    explain(
      explainSignatories(result, others, false),
      'member.stale',
      'This application changed after you opened this page. Nothing was removed. Close this and reload the page.',
    ),
  );
}

const explainDocument = (result: ActionResult): ActionResult =>
  explainAll(explainDraft(result), DOCUMENTS_EXPLAINED);

const uploadedSchema = z.object({ document_id: uuidSchema });

/** One file and what goes with it. The platform takes the file as the whole body, so it travels
 * beside the form's values. */
export async function addDocument(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const fields = z.object({ file: documentFile });
  const result = await runServerAction(
    z.intersection(draftInput(documentUploadSchema), fields),
    formData,
    async ({ memberId, rowVersion, idempotencyKey, values, file }) => {
      const saved = await apiPostFile(
        `/api/v1/members/${memberId}${uploadPath(values, rowVersion)}`,
        file,
        idempotencyKey,
      );
      const { document_id: documentId } = uploadedSchema.parse(saved);
      refresh();
      // The platform takes a payment's reference only once its file is there.
      redirect(
        values.documentType === 'PROOF_OF_PAYMENT'
          ? `/members/${memberId}/edit/documents/${documentId}`
          : `/members/${memberId}/documents`,
      );
    },
  );
  return explainDocument(result);
}

/** A document's last day and payment reference, both together. */
export async function saveDocumentDetails(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const documentId = z.object({ documentId: uuidSchema });
  const result = await runServerAction(
    z.intersection(draftInput(documentDetailsSchema), documentId),
    formData,
    async ({ memberId, rowVersion, idempotencyKey, values, documentId: id }) => {
      await apiPatch(
        `/api/v1/members/${memberId}/documents/${id}`,
        { row_version: rowVersion, ...documentDetailsWire(values) },
        idempotencyKey,
      );
      refresh();
      redirect(`/members/${memberId}/documents`);
    },
  );
  return explainDocument(result);
}

/** Destroys one document's file for good. */
export async function removeDocument(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(removeDocumentInput, formData, async (input) => {
    await apiPost(
      `/api/v1/members/${input.memberId}/documents/${input.documentId}/remove`,
      { row_version: input.rowVersion },
      input.idempotencyKey,
    );
  });
  return explain(
    explainDocument(result),
    'member.stale',
    'This application changed after you opened this page. Nothing was removed. Close this and reload the page.',
  );
}
