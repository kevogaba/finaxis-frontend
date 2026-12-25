'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explain } from '@/lib/api/explain-action-result';
import { PHONE_INVALID } from '@/lib/phone';
import {
  getMember,
  getMemberEmployments,
  getMemberIdentifiers,
  getMemberRelatedParties,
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
  explainStart,
  explainWithoutMembership,
  removeEmploymentInput,
  removePartyInput,
  startInput,
  type Explained,
} from './draft-input';
import { employmentFormSchema, employmentsWire, storedEmploymentsWire } from './employment-schema';
import { identityFormSchema, identityWire } from './identity-schema';
import {
  relatedPartiesDefaults,
  relatedPartiesFormSchema,
  relatedPartiesWire,
} from './related-parties-schema';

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

/**
 * `PUT /members/{id}` replaces the person and the addresses together, so each form reads the member
 * again and returns the half it does not hold. The version sent is the one the page was opened on:
 * a change made since is refused, and a retry repeats its first request exactly.
 */
async function amend(
  input: { idempotencyKey: string; memberId: string; rowVersion: number },
  body: Record<string, unknown>,
  section: '' | '/identifiers' | '/related-parties' | '/employments' = '',
  /** The record's tab that shows what was saved; the Overview without one. */
  tab: '' | '/addresses' | '/related-parties' | '/employment' = '',
): Promise<never> {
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
  return explainDraft(await savePerson(formData));
}

/** The same for a joint, group or corporate member, who has one name. */
export async function saveEntityName(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainDraft(
    await runServerAction(draftInput(entityFormSchema), formData, async (input) => {
      const { name, homeBranchId, preferredLanguage } = input.values;
      return await amend(input, {
        home_branch_id: homeBranchId,
        ...(preferredLanguage ? { preferred_language: preferredLanguage } : {}),
        name,
        addresses: storedAddressesWire(await getMember(input.memberId)),
      });
    }),
  );
}

export async function savePersonalDetails(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainWithoutMembership(await savePerson(formData));
}

export async function saveAddresses(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainWithoutMembership(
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
  );
}

/** `PUT /members/{id}/identifiers` replaces the whole set. */
export async function saveIdentity(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const sent = { phone: false };
  const result = await runServerAction(draftInput(identityFormSchema), formData, async (input) => {
    sent.phone = input.values.phone !== '';
    const { identifiers } = await getMemberIdentifiers(input.memberId);
    return await amend(
      input,
      { identifiers: identityWire(input.values, identifiers) },
      '/identifiers',
    );
  });
  // The refusal doesn't say which value. The form checks the others as the platform does, so what is
  // left is a phone number whose country's rules changed since this app last learnt them.
  return explain(
    explainDraft(result),
    'member.identifier_invalid',
    sent.phone
      ? "The phone number wasn't accepted. Nothing was saved."
      : "One of these wasn't accepted. Nothing was saved. Check them and try again.",
    sent.phone ? { phone: PHONE_INVALID } : {},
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
  const result = await runServerAction(
    draftInput(relatedPartiesFormSchema(null, own.data, undefined, part.data)),
    formData,
    async (input) => {
      const { parties } = await getMemberRelatedParties(input.memberId);
      return await amend(
        input,
        { related_parties: relatedPartiesWire(input.values, parties) },
        '/related-parties',
        '/related-parties',
      );
    },
  );
  return explainRelatedParties(result);
}

/** Takes one person out of the set, which the platform replaces whole. Read again rather than sent by
 * the page: a retry finds them gone already and repeats the same request. */
export async function removeRelatedParty(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(removePartyInput, formData, async (input) => {
    const { parties } = await getMemberRelatedParties(input.memberId);
    const kept = parties.filter(({ id }) => id !== input.partyId);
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
    explainRelatedParties(result),
    'member.stale',
    'This application changed after you opened this page. Nobody was removed. Close this and reload the page.',
  );
}

const PAYROLL_TAKEN = 'Another member or application has this payroll number with the employer.';

/** No refusal says which employment it is about, but a page changes only its own. */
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
