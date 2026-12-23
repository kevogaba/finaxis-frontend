'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPatch, apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  amendActionSchema,
  proposeActionSchema,
  proposeBody,
  versionActSchema,
  versionReasonActSchema,
} from './pack-form-rules';

const PACKS = '/platform-admin/regulatory-packs';

const createdSchema = z.object({ id: uuidSchema });

/** The refusals of a proposal that name a field of its form: the start date or the summary. */
const FIELD_OF_CODE: Readonly<Record<string, 'effectiveFrom' | 'changeSummary'>> = {
  'regulatory.pack_version_effective_from_not_future': 'effectiveFrom',
  'regulatory.pack_version_starts_before_predecessor': 'effectiveFrom',
  'regulatory.pack_version_change_summary_invalid': 'changeSummary',
};

/**
 * A named refusal lands on its field with the text the alert shows; the form-level alert keeps the
 * text and the request reference, so the refusal is never lost.
 */
function namedOnField(result: ActionResult): ActionResult {
  if (result.ok) return result;
  const field = result.code === null ? undefined : FIELD_OF_CODE[result.code];
  if (field === undefined) return result;
  return { ...result, fieldErrors: { ...result.fieldErrors, [field]: result.formError } };
}

const versionPath = (packId: string, versionId: string) =>
  `/api/v1/platform/regulatory-packs/${packId}/versions/${versionId}`;

/**
 * Proposes a `DRAFT` version of the pack. The version's record opens on success (the redirect is
 * rethrown by runServerAction); a refusal is named by its code, and the form maps the start date and
 * the summary to their fields.
 */
export async function proposePackVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(proposeActionSchema, formData, async (input) => {
    const created = createdSchema.parse(
      await apiPost(
        `/api/v1/platform/regulatory-packs/${input.packId}/versions`,
        proposeBody(input),
        input.idempotencyKey,
      ),
    );
    // Rethrown by runServerAction (unstable_rethrow): the proposer lands on the version they made.
    redirect(`${PACKS}/${input.packId}/versions/${created.id}`);
  });
  return namedOnField(result);
}

/** Replaces a `DRAFT`'s parameters with a new revision (its author only); the record opens on success. */
export async function amendPackVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(amendActionSchema, formData, async (input) => {
    await apiPatch(
      versionPath(input.packId, input.versionId),
      { parameters: input.parameters },
      input.idempotencyKey,
    );
    redirect(`${PACKS}/${input.packId}/versions/${input.versionId}`);
  });
}

/** Submits a `DRAFT` for a checker, recording its content digest. */
export async function submitPackVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(versionActSchema, formData, (input) =>
    apiPost(`${versionPath(input.packId, input.versionId)}/submit`, {}, input.idempotencyKey),
  );
}

/** Withdraws a `DRAFT` by its author, with a reason. */
export async function withdrawPackVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(versionReasonActSchema, formData, (input) =>
    apiPost(
      `${versionPath(input.packId, input.versionId)}/withdraw`,
      { reason: input.reason },
      input.idempotencyKey,
    ),
  );
}

/** Returns a `PENDING_APPROVAL` version to its author with the checker's reason. */
export async function returnPackVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(versionReasonActSchema, formData, (input) =>
    apiPost(
      `${versionPath(input.packId, input.versionId)}/return`,
      { reason: input.reason },
      input.idempotencyKey,
    ),
  );
}

/** Rejects a `PENDING_APPROVAL` version with the checker's reason. */
export async function rejectPackVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(versionReasonActSchema, formData, (input) =>
    apiPost(
      `${versionPath(input.packId, input.versionId)}/reject`,
      { reason: input.reason },
      input.idempotencyKey,
    ),
  );
}

/** Approves a `PENDING_APPROVAL` version another person proposed; the version it replaces is superseded. */
export async function approvePackVersion(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(versionActSchema, formData, (input) =>
    apiPost(`${versionPath(input.packId, input.versionId)}/approve`, {}, input.idempotencyKey),
  );
}
