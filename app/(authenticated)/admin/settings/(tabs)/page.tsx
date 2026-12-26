import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { ErrorState } from '@/components/data-display/error-state';
import { load } from '@/lib/api/load';
import { approvedMappingSets } from '@/modules/accounting/posting-rules/posting-rule-service';
import { SettingsCatalogue } from '@/modules/administration/settings/components/settings-catalogue';
import { listSettings } from '@/modules/administration/settings/settings-service';
import { listPendingSwitchRequests } from '@/modules/administration/settings/switch-requests/switch-request-service';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The layout says so; this keeps the page from calling the platform.
  if (!canTenantWide(holder, 'settings.view')) return null;

  const [settings, mappingSets, pending] = await Promise.all([
    load(listSettings()),
    canAllTenantWide(holder, withViews(['account_mapping.view'])) ? approvedMappingSets() : null,
    load(listPendingSwitchRequests()),
  ]);
  if (!settings.ok) {
    return (
      <Paper>
        <ErrorState problem={settings.problem} />
      </Paper>
    );
  }
  return (
    <SettingsCatalogue
      settings={settings.value.items}
      truncated={settings.value.page.hasNext}
      holder={holder}
      mappingSets={mappingSets}
      pendingRequests={pending.ok ? pending.value.items : null}
      // I2: lets a Server Action refuse a stale submit if the user switched organisation elsewhere
      // (07's business-date page uses the same shape).
      contextOrganisationId={
        selected.kind === 'resolved' ? selected.context.organization.id : undefined
      }
    />
  );
}
