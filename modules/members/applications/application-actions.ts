'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explain } from '@/lib/api/explain-action-result';
import { getMember, getMemberIdentifiers } from '../record/member-record-service';
import {
  addressesFormSchema,
  addressesWire,
  personalFormSchema,
  personWire,
  startFormSchema,
  storedAddressesWire,
  storedPersonWire,
} from './application-schemas';
import {
  draftInput,
  explainDraft,
  explainStart,
  explainWithoutMembership,
  startInput,
} from './draft-input';
import { identityFormSchema, identityWire } from './identity-schema';

const startedSchema = z.object({ id: uuidSchema });

/** Starts an application (`POST /members`): the caller becomes its author. Only an individual, until
 * the platform takes the other types. */
export async function startApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainStart(
    await runServerAction(startInput(startFormSchema), formData, async (input) => {
      const { firstName, middleName, lastName, homeBranchId, preferredLanguage } = input.values;
      const started = startedSchema.parse(
        await apiPost(
          '/api/v1/members',
          {
            member_type: 'INDIVIDUAL',
            home_branch_id: homeBranchId,
            ...(preferredLanguage ? { preferred_language: preferredLanguage } : {}),
            person: {
              first_name: firstName,
              ...(middleName ? { middle_name: middleName } : {}),
              last_name: lastName,
            },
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
  section: '' | '/identifiers' = '',
  /** The record's tab that shows what was saved; the Overview without one. */
  tab: '' | '/addresses' = '',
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
          person: storedPersonWire(member),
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
  // left is a phone number of the wrong length for its country.
  return explain(
    explainDraft(result),
    'member.identifier_invalid',
    sent.phone
      ? "The phone number wasn't accepted. Nothing was saved."
      : "One of these wasn't accepted. Nothing was saved. Check them and try again.",
    sent.phone
      ? {
          phone:
            'Check the number. Start with + and the country code if it is from another country.',
        }
      : {},
  );
}
