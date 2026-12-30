import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { ErrorState } from '@/components/data-display/error-state';
import { load } from '@/lib/api/load';
import { approvedMappingSets } from '@/modules/accounting/posting-rules/posting-rule-service';
import { settingsOf, type SettingsSection } from '../settings-rules';
import { listSettings } from '../settings-service';
import { listPendingSwitchRequests } from '../switch-requests/switch-request-service';
import { SettingsCatalogue } from './settings-catalogue';

/** One tab of the settings, reading beside them only what its own rows show. */
export async function SettingsTab({ section }: { section: SettingsSection }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The layout says so; this keeps the page from calling the platform.
  if (!canTenantWide(holder, 'settings.view')) return null;

  const [settings, mappingSets, pending] = await Promise.all([
    load(listSettings()),
    (section === 'members' || section === 'payments') &&
    canAllTenantWide(holder, withViews(['account_mapping.view']))
      ? approvedMappingSets()
      : null,
    section === 'approvals' ? load(listPendingSwitchRequests()) : null,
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
      settings={settingsOf(section, settings.value.items)}
      truncated={settings.value.page.hasNext}
      holder={holder}
      mappingSets={mappingSets}
      pendingRequests={pending?.ok ? pending.value.items : null}
      // I2: lets a Server Action refuse a stale submit if the user switched organisation elsewhere
      // (07's business-date page uses the same shape).
      contextOrganisationId={
        selected.kind === 'resolved' ? selected.context.organization.id : undefined
      }
    />
  );
}
