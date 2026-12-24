import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { can, permissionHolder } from '@/auth/permissions';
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
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { RotateDataKeyAction } from '@/modules/platform-administration/data-keys/components/rotate-data-key-action';
import { DataKeyTable } from '@/modules/platform-administration/data-keys/components/data-key-table';
import { parseDataKeyListQuery } from '@/modules/platform-administration/data-keys/data-key-query';
import { listTenantDataKeys } from '@/modules/platform-administration/data-keys/data-key-service';
import {
  activeVersionOf,
  canRotateDataKey,
  emptyKeyCopy,
  rotatableVersion,
  rotationNotice,
} from '@/modules/platform-administration/data-keys/data-key-rules';
import { parseInstitutionId } from '@/modules/platform-administration/tenants/institution-id';
import { getTenant } from '@/modules/platform-administration/tenants/tenant-service';

export const metadata: Metadata = { title: 'Data keys' };

const DESCRIPTION =
  "The institution's data key versions, and rotation. Times are UTC. A key's material is never shown.";

interface DataKeysTabProps {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * An institution's data key versions, newest first (ADR 0060 W6). The layout holds the hero; a holder
 * of `tenant_data_key.view` reads the list, and a holder of the rotate code, with its view, sees
 * "Rotate key" while the key can rotate, and "Destroy" on a retired version with nothing under it.
 */
export default async function DataKeysTab({ params, searchParams }: DataKeysTabProps) {
  const tenantId = parseInstitutionId((await params).tenantId);
  if (!tenantId) notFound(); // before any read

  const path = `/platform-admin/tenants/${tenantId}/data-keys`;
  const urlParams = toSearchParams(await searchParams);
  const query = parseDataKeyListQuery(urlParams);
  const [tenant, selected, keys, newest] = await Promise.all([
    load(getTenant(tenantId)),
    getCurrentContextProfile(),
    load(listTenantDataKeys(tenantId, query)),
    // Rotation retires the newest version, so it is judged on that one row, not on this page.
    load(listTenantDataKeys(tenantId, { page: 0, size: 1 })),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  // Rotation is judged tenant-wide (BG-33): the holder carries the codes held tenant-wide.
  const holder = permissionHolder(resolved?.profile);

  // The layout renders the institution's own failure and drops this tab; this shows only when the
  // two reads disagree.
  if (!tenant.ok) {
    return (
      <SectionCard title="Data keys" description={DESCRIPTION}>
        <ErrorState problem={tenant.problem} />
      </SectionCard>
    );
  }
  if (!can(holder, 'tenant_data_key.view')) {
    return (
      <SectionCard title="Data keys" description={DESCRIPTION}>
        <ForbiddenState />
      </SectionCard>
    );
  }

  if (!keys.ok) {
    return (
      <SectionCard title="Data keys" description={DESCRIPTION}>
        {keys.problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={keys.problem} />
        )}
      </SectionCard>
    );
  }

  const redirectPage = lastPageIfPastEnd(keys.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(path, urlParams, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  // Rotation acts on the newest version, which is the active one whenever the tenant has a key. The
  // offer is judged on that row, so it holds on every page of the list.
  const newestVersions = newest.ok ? newest.value.items : [];
  const active = activeVersionOf(newestVersions);
  const rotatable = rotatableVersion(tenant.value.status, newestVersions);
  const notice = rotationNotice(urlParams, active?.version ?? null);
  const empty = emptyKeyCopy(tenant.value.status);
  const rotateAction = !canRotateDataKey(holder) ? undefined : !newest.ok ? (
    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
      The key could not be read. Refresh the page to try again.
    </Typography>
  ) : rotatable !== null ? (
    <RotateDataKeyAction
      tenantId={tenantId}
      tenantName={tenant.value.displayName}
      activeVersion={rotatable.version}
      contextOrganisationId={resolved?.context.organization.id}
    />
  ) : undefined;

  return (
    <SectionCard title="Data keys" description={DESCRIPTION} actions={rotateAction}>
      <Box sx={{ display: 'grid', gap: 3 }}>
        {notice !== null && <Alert severity="success">{notice}</Alert>}
        {keys.value.items.length === 0 ? (
          <Box sx={{ p: 4.5 }}>
            <EmptyState title={empty.title} description={empty.description} />
          </Box>
        ) : (
          <ListNavigationProvider>
            <Box sx={{ position: 'relative' }}>
              <ListNavigationProgress />
              <ListBusyRegion>
                <DataKeyTable
                  versions={keys.value.items}
                  destroyFor={
                    canRotateDataKey(holder)
                      ? {
                          tenantId,
                          tenantName: tenant.value.displayName,
                          contextOrganisationId: resolved?.context.organization.id,
                        }
                      : undefined
                  }
                />
              </ListBusyRegion>
              <TablePaginationBar page={keys.value.page} />
            </Box>
          </ListNavigationProvider>
        )}
      </Box>
    </SectionCard>
  );
}
