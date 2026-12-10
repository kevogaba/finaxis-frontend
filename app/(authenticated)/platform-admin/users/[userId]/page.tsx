import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { parseUserId } from '@/modules/administration/users/user-rules';
import { GlobalAccountRecord } from '@/modules/platform-administration/users/components/global-account-record';
import { getGlobalUser } from '@/modules/platform-administration/users/global-user-service';
import { PLATFORM_USERS_HREF } from '@/modules/platform-administration/users/institution-user-query';

export const metadata: Metadata = { title: 'User' };

const EYEBROW = 'Platform administration · User';

interface PlatformUserPageProps {
  params: Promise<{ userId: string }>;
}

/** An account across all institutions (BG-10, spec §11.3): `GET /platform/users/{id}`, with the
 * account's institutions, phone and last sign-in. */
export default async function PlatformUserPage({ params }: PlatformUserPageProps) {
  const userId = parseUserId((await params).userId);
  if (!userId) notFound(); // rule 7: before any read

  const [user, selected] = await Promise.all([
    load(getGlobalUser(userId)),
    getCurrentContextProfile(),
  ]);
  if (!user.ok) {
    if (user.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="User" />
        <Paper>
          {user.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={user.problem} />
          )}
        </Paper>
      </>
    );
  }
  const resolved = selected.kind === 'resolved' ? selected : null;
  return (
    <GlobalAccountRecord
      user={user.value}
      back={{ href: PLATFORM_USERS_HREF, label: 'Back to users' }}
      eyebrow={EYEBROW}
      holder={permissionHolder(resolved?.profile)}
      signedInUserId={resolved?.profile.user_id ?? null}
      contextOrganisationId={resolved?.context.organization.id}
    />
  );
}
