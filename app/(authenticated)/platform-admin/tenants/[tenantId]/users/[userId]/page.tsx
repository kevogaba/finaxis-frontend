import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { parseUserId } from '@/modules/administration/users/user-rules';
import { parseInstitutionId } from '@/modules/platform-administration/tenants/institution-id';
import { getTenant } from '@/modules/platform-administration/tenants/tenant-service';
import { AccountRecord } from '@/modules/platform-administration/users/components/account-record';
import {
  institutionUsersHref,
  PLATFORM_USERS_HREF,
} from '@/modules/platform-administration/users/institution-user-query';
import { getInstitutionUser } from '@/modules/platform-administration/users/institution-user-service';

export const metadata: Metadata = { title: 'User record' };

const FALLBACK_EYEBROW = 'Platform administration · Institution user';

interface InstitutionUserPageProps {
  params: Promise<{ tenantId: string; userId: string }>;
}

/** A person as an institution's user (spec §11.2): its own hero, so the account's actions never
 * share a page with the institution's own Suspend and Deprovision (Ruling 1). */
export default async function InstitutionUserPage({ params }: InstitutionUserPageProps) {
  const raw = await params;
  const tenantId = parseInstitutionId(raw.tenantId);
  const userId = parseUserId(raw.userId);
  if (!tenantId || !userId) notFound(); // rule 7: before any read

  const selected = await getCurrentContextProfile();
  // The institution's name (`GET /platform/tenants/{id}`) needs `tenant.view`, which this page
  // doesn't (it needs `user.view`, as the account record that links here does): without it there is
  // no read, which the platform would audit as a denial, and Back leads to the account instead of
  // the institution's own Users tab, which the same permission guards.
  const canReadTenant =
    selected.kind === 'resolved' &&
    canTenantWide(permissionHolder(selected.profile), 'tenant.view');
  const [user, tenant] = await Promise.all([
    load(getInstitutionUser(tenantId, userId)),
    canReadTenant ? load(getTenant(tenantId)) : null,
  ]);
  if (!user.ok) {
    if (user.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow={FALLBACK_EYEBROW} title="User record" />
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
  // The institution's name only labels the page: a failed read falls back to plain words (rule 9).
  const institution = tenant?.ok ? tenant.value.displayName : null;
  return (
    <AccountRecord
      user={user.value}
      back={
        canReadTenant
          ? { href: institutionUsersHref(tenantId), label: 'Back to users' }
          : { href: `${PLATFORM_USERS_HREF}/${userId}`, label: 'Back to account' }
      }
      eyebrow={institution ? `Platform administration · User in ${institution}` : FALLBACK_EYEBROW}
      membershipLabel={
        institution ? `Membership in ${institution}` : 'Membership in this institution'
      }
      holder={{ permissions: resolved?.profile.permissions ?? [] }}
      signedInUserId={resolved?.profile.user_id ?? null}
      contextOrganisationId={resolved?.context.organization.id}
    />
  );
}
