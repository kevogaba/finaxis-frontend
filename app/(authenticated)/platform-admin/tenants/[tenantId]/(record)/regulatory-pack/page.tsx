import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import AddOutlined from '@mui/icons-material/AddOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { can, type PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { resolvePlatformUserNames } from '@/modules/platform-administration/audit/audit-service';
import { BindingDecisionActions } from '@/modules/platform-administration/regulatory/components/binding-decision-actions';
import { BindingHistoryTable } from '@/modules/platform-administration/regulatory/components/binding-history-table';
import { listTenantBindings } from '@/modules/platform-administration/regulatory/binding-service';
import { parseBindingListQuery } from '@/modules/platform-administration/regulatory/binding-query';
import {
  bindingOffers,
  canRequestBinding,
  institutionZone,
  isSeedActor,
  PENDING_REQUEST_NOTE,
} from '@/modules/platform-administration/regulatory/binding-rules';
import { listCountryPacks } from '@/modules/platform-administration/regulatory/pack-service';
import { parseInstitutionId } from '@/modules/platform-administration/tenants/institution-id';
import { getTenant } from '@/modules/platform-administration/tenants/tenant-service';

export const metadata: Metadata = { title: 'Regulatory pack' };

const DESCRIPTION =
  'The regulatory pack this institution is bound to, and its history. A second person approves each change.';

interface RegulatoryPackTabProps {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * An institution's regulatory pack history, newest request first (ADR 0060 W3). The layout holds
 * the hero; a holder of `regulatory_pack.view` reads the list, and a holder of the request code sees
 * the request button. Each pending binding carries the decisions the caller may take.
 */
export default async function RegulatoryPackTab({ params, searchParams }: RegulatoryPackTabProps) {
  const tenantId = parseInstitutionId((await params).tenantId);
  if (!tenantId) notFound(); // rule 7: before any read
  const path = `/platform-admin/tenants/${tenantId}/regulatory-pack`;

  const urlParams = toSearchParams(await searchParams);
  const query = parseBindingListQuery(urlParams);
  const [tenant, selected, bindings, pending] = await Promise.all([
    load(getTenant(tenantId)),
    getCurrentContextProfile(),
    load(listTenantBindings(tenantId, query)),
    // One row is enough: the request button is disabled while any request awaits its decision.
    load(listTenantBindings(tenantId, { page: 0, size: 1, status: 'PENDING_APPROVAL' })),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder: PermissionHolder = { permissions: resolved?.profile.permissions ?? [] };
  const callerId = resolved?.profile.user_id ?? null;

  // The layout renders the institution's own failure and drops this tab; this shows only when the
  // two reads (the layout's and this one) disagree.
  if (!tenant.ok) {
    return (
      <SectionCard title="Regulatory pack" description={DESCRIPTION}>
        <ErrorState problem={tenant.problem} />
      </SectionCard>
    );
  }
  if (!can(holder, 'regulatory_pack.view')) {
    return (
      <SectionCard title="Regulatory pack" description={DESCRIPTION}>
        <ForbiddenState />
      </SectionCard>
    );
  }

  // A failed pending read leaves the button enabled: the platform then refuses a second request.
  const awaiting = pending.ok && pending.value.items.length > 0;
  const requestButton = canRequestBinding(tenant.value.status, holder) ? (
    awaiting ? (
      <Box sx={{ display: 'grid', gap: 1, justifyItems: 'end' }}>
        <Button
          variant="contained"
          startIcon={<AddOutlined />}
          disabled
          aria-describedby={`${tenantId}-pending-request`}
        >
          Request a pack
        </Button>
        <Typography
          id={`${tenantId}-pending-request`}
          variant="caption"
          sx={{ color: 'text.secondary' }}
        >
          {PENDING_REQUEST_NOTE}
        </Typography>
      </Box>
    ) : (
      <Button
        component={NextLink}
        href={`${path}/request`}
        variant="contained"
        startIcon={<AddOutlined />}
      >
        Request a pack
      </Button>
    )
  ) : undefined;

  if (!bindings.ok) {
    return (
      <SectionCard title="Regulatory pack" description={DESCRIPTION} actions={requestButton}>
        {bindings.problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={bindings.problem} />
        )}
      </SectionCard>
    );
  }

  const redirectPage = lastPageIfPastEnd(bindings.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(path, urlParams, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  // Names and pack labels are for the rows on this page only: a failed read falls back to "Unnamed
  // person" and the bare code, so the history still shows. The migration sentinels are never looked
  // up (they are not users).
  const [names, packs] = await Promise.all([
    resolvePlatformUserNames(
      bindings.value.items.flatMap((binding) =>
        [binding.requestedBy, binding.decidedBy].filter(
          (id): id is string => id !== null && !isSeedActor(id),
        ),
      ),
    ),
    load(listCountryPacks(tenant.value.countryCode)),
  ]);
  const packNames = new Map(
    packs.ok ? packs.value.items.map((pack) => [pack.packCode, pack.name] as const) : [],
  );
  const timeZone = institutionZone(tenant.value.timezone);
  const contextOrganisationId = resolved?.context.organization.id;
  const rows = bindings.value.items.map((binding) => {
    const offers = bindingOffers(binding, callerId, holder, tenant.value.status);
    return {
      binding,
      actions:
        offers.length > 0 ? (
          <BindingDecisionActions
            tenantId={tenantId}
            bindingId={binding.id}
            offers={offers}
            contextOrganisationId={contextOrganisationId}
          />
        ) : null,
    };
  });
  const requestable = canRequestBinding(tenant.value.status, holder);

  return (
    <SectionCard title="Regulatory pack" description={DESCRIPTION} actions={requestButton}>
      {bindings.value.items.length === 0 ? (
        <Box sx={{ p: 4.5 }}>
          <EmptyState
            title="No regulatory pack yet"
            description={
              requestable
                ? 'The institution has no pack in force. A request names one for it.'
                : 'The institution has no regulatory pack history.'
            }
          />
        </Box>
      ) : (
        <ListNavigationProvider>
          <Box sx={{ position: 'relative' }}>
            <ListNavigationProgress />
            <ListBusyRegion>
              <BindingHistoryTable
                rows={rows}
                callerId={callerId}
                names={names}
                packNames={packNames}
                timeZone={timeZone}
              />
            </ListBusyRegion>
            <TablePaginationBar page={bindings.value.page} />
          </Box>
        </ListNavigationProvider>
      )}
    </SectionCard>
  );
}
