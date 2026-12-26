import 'server-only';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getMember } from '../record/member-record-service';
import { changeHref } from './change-query';
import { statedSections } from './propose';

/** A save for a member already admitted: a change, which a second person approves. It always has
 * room for files, because only its proposer can add them and only until it is decided. */
export async function proposeChange(
  input: { idempotencyKey: string; memberId: string; rowVersion: number },
  body: Readonly<Record<string, unknown>>,
): Promise<never> {
  const sections = statedSections(await getMember(input.memberId), body);
  // The platform would refuse it, and record the try as a guess at a hidden value.
  if (Object.keys(sections).length === 0) {
    throw new BackendApiError(422, { code: 'member.change_empty', requestId: null });
  }
  const { id } = z
    .object({ id: uuidSchema })
    .parse(
      await apiPost(
        `/api/v1/members/${input.memberId}/changes`,
        { row_version: input.rowVersion, ...sections, documents: true },
        input.idempotencyKey,
      ),
    );
  refresh();
  redirect(changeHref(input.memberId, id));
}
