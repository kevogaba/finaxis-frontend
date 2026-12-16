import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import {
  RecordAuditTab,
  type RecordAuditView,
} from '@/modules/administration/audit/components/record-audit-tab';
import { parseUserId } from '@/modules/administration/users/user-rules';
import { getUser } from '@/modules/administration/users/user-service';

export const metadata: Metadata = { title: 'User audit trail' };

const ABOUT_NOTE =
  "Events recorded before the platform's update may be missing under About this person; the Account and Membership filters on the audit trail still find them.";

const NOT_HERE =
  "Role and branch assignment changes are recorded on each assignment and branch, so they don't appear here.";

interface UserAuditPageProps {
  params: Promise<{ userId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Two views (BG-16): `subject_user_id` joins a person's record, account and membership. */
export default async function UserAuditPage({ params, searchParams }: UserAuditPageProps) {
  const userId = parseUserId((await params).userId);
  if (!userId) notFound(); // rule 7: before any read, like the layout (16's tab pages)
  const user = await load(getUser(userId)); // cached: the layout's read
  if (!user.ok) return null; // the layout renders the failure
  const views: [RecordAuditView, ...RecordAuditView[]] = [
    { value: 'about', label: 'About this person', filter: { subjectUserId: userId } },
    { value: 'actor', label: 'Performed by this person', filter: { actorId: userId } },
  ];
  return (
    <RecordAuditTab
      views={views}
      params={toSearchParams(await searchParams)}
      path={`/admin/users/${userId}/audit`}
      description={`What happened to this person's record, account and membership, and what they did. ${NOT_HERE}`}
      note={ABOUT_NOTE}
    />
  );
}
