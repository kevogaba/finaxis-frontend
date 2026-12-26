import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { toQueryString } from '@/lib/api/query-string';
import {
  memberEmploymentsSchema,
  memberIdentifiersSchema,
  memberRecordSchema,
  memberRelatedPartiesSchema,
  memberTransitionsSchema,
} from './member-record-contract';
import { memberDocumentsSchema } from './documents-contract';
import { readinessSchema } from '../applications/readiness-contract';
import { mandatePageSchema, memberSignatoriesSchema } from './signatories-contract';

const path = (memberId: string) => `/api/v1/members/${uuidSchema.parse(memberId)}`;

/** One member in full (`member.view`, target-aware). Cached for the request: the record's header
 * and its Overview read it once between them. */
export const getMember = cache(async (memberId: string) => {
  return await apiGet(path(memberId), memberRecordSchema);
});

/** The member's current identifiers, at most one of each type. Cached for the request: a draft's
 * Overview and header and the Identity tab all read it. */
export const getMemberIdentifiers = cache(async (memberId: string) => {
  return await apiGet(`${path(memberId)}/identifiers`, memberIdentifiersSchema);
});

/** The member's current next of kin, nominees and beneficiaries, in the order they were added. Cached
 * for the request, as the identifiers are. */
export const getMemberRelatedParties = cache(async (memberId: string) => {
  return await apiGet(`${path(memberId)}/related-parties`, memberRelatedPartiesSchema);
});

/** Where the member works and has worked, by first day: at most twenty. Cached for the request, as
 * the identifiers are. */
export const getMemberEmployments = cache(async (memberId: string) => {
  return await apiGet(`${path(memberId)}/employments`, memberEmploymentsSchema);
});

/** Who signs for a joint, group or corporate member: at most fifty. Cached for the request, as the
 * identifiers are. */
export const getMemberSignatories = cache(async (memberId: string) => {
  return await apiGet(`${path(memberId)}/signatories`, memberSignatoriesSchema);
});

/** One page of the members a person signs for, by name. */
export async function listMandates(
  memberId: string,
  { page, size }: { page: number; size: number },
) {
  return await apiGet(
    `${path(memberId)}/mandates${toQueryString({ page, size })}`,
    mandatePageSchema,
  );
}

/** What a member's file holds: at most twenty-two documents, by type and then age. */
export const getMemberDocuments = cache(async (memberId: string) => {
  return await apiGet(`${path(memberId)}/documents`, memberDocumentsSchema);
});

/** Everything a draft still lacks (`member.capture` at its branch). Cached for the request: its
 * header and its Overview both read it. */
export const getMemberReadiness = cache(async (memberId: string) => {
  return await apiGet(`${path(memberId)}/readiness`, readinessSchema);
});

/** One page of what happened to a member, the newest first. */
export async function listMemberTransitions(
  memberId: string,
  { page, size }: { page: number; size: number },
) {
  return await apiGet(
    `${path(memberId)}/transitions${toQueryString({ page, size })}`,
    memberTransitionsSchema,
  );
}
