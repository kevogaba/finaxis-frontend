import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ErrorState } from '@/components/data-display/error-state';
import { load } from '@/lib/api/load';
import { parseUserId } from '@/modules/administration/users/user-rules';
import { getMembership } from '@/modules/administration/users/user-service';

export const metadata: Metadata = { title: 'Member' };

interface ByMembershipPageProps {
  params: Promise<{ membershipId: string }>;
}

/** The header search's Members hit carries a membership id; the record that opens is the user's.
 * This resolves one to the other (BG-19) and shows nothing of its own. */
export default async function ByMembershipPage({ params }: ByMembershipPageProps) {
  const membershipId = parseUserId((await params).membershipId);
  if (!membershipId) notFound(); // before any read
  const membership = await load(getMembership(membershipId));
  if (!membership.ok) {
    // Only a missing membership is "not found"; a failed read says so and can be retried.
    if (membership.problem.code === 'resource_not_found') notFound();
    return <ErrorState problem={membership.problem} />;
  }
  redirect(`/admin/users/${membership.value.userId}`);
}
