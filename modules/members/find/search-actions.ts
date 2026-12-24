'use server';

import { headers } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { contextSelectionRedirectPath } from '@/auth/context-selection-redirect';
import { getCurrentContextProfile } from '@/auth/context-service';
import { CONTEXT_CHANGED_MESSAGE } from '@/lib/api/action-result';
import { redirectIfSessionLost } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { describeProblem } from '@/lib/api/problem';
import { apiSearch } from '@/lib/api/tenant-api';
import type { PageMetadata } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import type { MemberRow } from '../register/components/member-directory-table';
import { memberPageSchema } from '../register/member-contract';
import { DEFAULT_REGISTER_PAGE_SIZE } from '../register/member-query';
import { searchBody, searchFormSchema, type SearchFormValues } from './search-criterion';

export type SearchOutcome =
  | { kind: 'found'; rows: MemberRow[]; page: PageMetadata }
  | { kind: 'refused'; message: string; field: 'value' | null };

const IN_A_SENTENCE: Record<SearchFormValues['identifierType'], string> = {
  NATIONAL_ID: 'a national ID number',
  PASSPORT: 'a passport number',
  TAX_ID: 'a tax number',
  REGISTRATION_NUMBER: 'a registration number',
  PHONE: 'a phone number',
  EMAIL: 'an email address',
};

const refused = (message: string, field: 'value' | null = null): SearchOutcome => ({
  kind: 'refused',
  message,
  field,
});

function refusal(error: unknown, values: SearchFormValues): SearchOutcome {
  const problem = describeProblem(error);
  switch (problem.code) {
    case 'member.identifier_invalid': {
      return refused(
        `This can't be ${IN_A_SENTENCE[values.identifierType]}. Check it and search again.`,
        'value',
      );
    }
    case 'rate_limit_exceeded':
      return refused('Too many searches. Wait a minute, then search again.');
    case 'data_keys.unavailable':
      return refused(
        "Identity numbers and contacts can't be searched right now. Search by name or member number, and tell your administrator if it keeps happening.",
      );
    default:
      return refused(
        problem.requestId ? `${problem.message} Reference: ${problem.requestId}` : problem.message,
      );
  }
}

/**
 * The member search: a read behind a Server Action, so that what a person typed is never in a URL
 * (ADR 0062 P11). It never calls `runServerAction`, which refreshes the page; a failure is an answer,
 * and only a lost session or context navigates.
 */
export async function searchMembers(
  contextOrganisationId: string,
  values: SearchFormValues,
  page: number,
): Promise<SearchOutcome> {
  const parsed = searchFormSchema.safeParse(values);
  if (!parsed.success) {
    return refused(parsed.error.issues[0]?.message ?? 'Check the search and try again.', 'value');
  }
  if (!Number.isInteger(page) || page < 0) return refused('Search again.');

  try {
    const selected = await getCurrentContextProfile();
    if (selected.kind !== 'resolved') redirect(contextSelectionRedirectPath(await headers()));
    if (selected.context.organization.id !== contextOrganisationId) {
      return refused(CONTEXT_CHANGED_MESSAGE);
    }
    const read = (number: number) =>
      apiSearch(
        '/api/v1/members/search',
        { ...searchBody(parsed.data), page: number, size: DEFAULT_REGISTER_PAGE_SIZE },
        memberPageSchema,
      );
    const [first, branches] = await Promise.all([read(page), getBranchIndex()]);
    const lastPage = lastPageIfPastEnd(first.page);
    const found = lastPage === null ? first : await read(lastPage);
    return {
      kind: 'found',
      rows: found.items.map((member) => ({
        member,
        branch: branches.get(member.homeBranchId)?.name ?? `Branch ${shortId(member.homeBranchId)}`,
      })),
      page: found.page,
    };
  } catch (error) {
    unstable_rethrow(error);
    redirectIfSessionLost(error, await headers());
    return refusal(error, parsed.data);
  }
}
