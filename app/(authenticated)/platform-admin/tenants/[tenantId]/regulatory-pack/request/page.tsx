import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { can, type PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { listTenantBindings } from '@/modules/platform-administration/regulatory/binding-service';
import { BindingRequestForm } from '@/modules/platform-administration/regulatory/components/binding-request-form';
import { isOperatingStatus } from '@/modules/platform-administration/regulatory/binding-rules';
import { listCountryPacks } from '@/modules/platform-administration/regulatory/pack-service';
import { parseInstitutionId } from '@/modules/platform-administration/tenants/institution-id';
import { getTenant } from '@/modules/platform-administration/tenants/tenant-service';

export const metadata: Metadata = { title: 'Request a regulatory pack' };

const EYEBROW = 'Platform administration · Institution record';

interface RequestPackPageProps {
  params: Promise<{ tenantId: string }>;
}

/**
 * Requests a regulatory pack for an institution. The pack list is the country's ACTIVE packs, one
 * page of 100 (a bounded picker, AGENTS.md). A bound institution's change takes a start date; an
 * unbound one's initial pack takes none. A second person approves the request.
 */
export default async function RequestRegulatoryPackPage({ params }: RequestPackPageProps) {
  const tenantId = parseInstitutionId((await params).tenantId);
  if (!tenantId) notFound(); // rule 7: before any read

  const [tenant, selected] = await Promise.all([
    load(getTenant(tenantId)),
    getCurrentContextProfile(),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder: PermissionHolder = { permissions: resolved?.profile.permissions ?? [] };
  const header = (
    <PageHeader
      eyebrow={EYEBROW}
      title="Request a regulatory pack"
      description="A second person approves the request before the pack takes effect."
    />
  );

  if (!tenant.ok) {
    if (tenant.problem.code === 'resource_not_found') notFound();
    return (
      <>
        {header}
        <Paper>
          {tenant.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={tenant.problem} />
          )}
        </Paper>
      </>
    );
  }
  if (!can(holder, 'regulatory_binding.request') || !can(holder, 'regulatory_pack.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  if (!isOperatingStatus(tenant.value.status)) {
    return (
      <>
        {header}
        <Paper>
          <EmptyState
            title="Not allowed in this status"
            description="A regulatory pack is requested only for an active or suspended institution."
          />
        </Paper>
      </>
    );
  }

  const [pending, packs] = await Promise.all([
    load(listTenantBindings(tenantId, { page: 0, size: 1, status: 'PENDING_APPROVAL' })),
    load(listCountryPacks(tenant.value.countryCode, 'ACTIVE')),
  ]);
  if (!pending.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={pending.problem} />
        </Paper>
      </>
    );
  }
  if (pending.value.items.length > 0) {
    return (
      <>
        {header}
        <Paper>
          <EmptyState
            title="A request is already awaiting approval"
            description="Wait for its decision on the regulatory pack history, then request a change."
          />
        </Paper>
      </>
    );
  }

  const options = packs.ok
    ? packs.value.items.map((pack) => ({
        value: pack.packCode,
        label: `${pack.name} (${pack.packCode})`,
      }))
    : [];
  // A forbidden read and a failed one say different things: the first is the caller's access.
  const packsNote = !packs.ok
    ? packs.problem.code === 'forbidden'
      ? "You can't list the country's packs. Ask a platform administrator to choose one."
      : "The country's packs couldn't be loaded. Reload the page to try again."
    : packs.value.page.hasNext
      ? "Showing the country's first 100 active packs."
      : null;

  return (
    <>
      {header}
      <Paper>
        <BindingRequestForm
          tenantId={tenantId}
          packs={options}
          packsNote={packsNote}
          bound={tenant.value.regulatoryPackCode !== null}
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref={`/platform-admin/tenants/${tenantId}/regulatory-pack`}
        />
      </Paper>
    </>
  );
}
