import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { load } from '@/lib/api/load';
import { SettingRow } from '@/modules/administration/settings/components/settings-catalogue';
import { settingValueLabel } from '@/modules/administration/settings/settings-rules';
import { parseInstitutionId } from '@/modules/platform-administration/tenants/institution-id';
import { PlatformSettingActions } from '@/modules/platform-administration/tenants/components/platform-setting-actions';
import {
  canManagePlatformSettings,
  RETENTION_DESCRIPTION,
  RETENTION_KEY,
  SETTINGS_NEED_ACTIVE,
} from '@/modules/platform-administration/tenants/platform-setting-rules';
import {
  getTenant,
  listPlatformSettings,
} from '@/modules/platform-administration/tenants/tenant-service';

export const metadata: Metadata = { title: 'Settings' };

const DESCRIPTION =
  "Settings only the platform changes. Every change is recorded in the institution's audit trail.";

interface SettingsTabProps {
  params: Promise<{ tenantId: string }>;
}

/** An institution's platform-only settings (BG-12, spec §8 entry 22): today the audit retention
 * period. The hero is the layout's; a holder without `tenant_setting.manage_platform` gets the
 * inline state with no backend call (the tab is hidden for them). */
export default async function SettingsTab({ params }: SettingsTabProps) {
  const tenantId = parseInstitutionId((await params).tenantId);
  if (!tenantId) notFound(); // rule 7: before any read

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  if (!canManagePlatformSettings({ permissions: resolved?.profile.permissions ?? [] })) {
    return (
      <SectionCard title="Settings" description={DESCRIPTION}>
        <ForbiddenState />
      </SectionCard>
    );
  }

  const [tenant, settings] = await Promise.all([
    load(getTenant(tenantId)),
    load(listPlatformSettings(tenantId)),
  ]);
  // The layout renders the institution's own failure; this shows only when the two reads disagree.
  if (!tenant.ok) {
    return (
      <SectionCard title="Settings" description={DESCRIPTION}>
        <ErrorState problem={tenant.problem} />
      </SectionCard>
    );
  }
  if (!settings.ok) {
    return (
      <SectionCard title="Settings" description={DESCRIPTION}>
        {settings.problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={settings.problem} />
        )}
      </SectionCard>
    );
  }

  const retention = settings.value.items.find((setting) => setting.key === RETENTION_KEY);
  const active = tenant.value.status === 'ACTIVE';
  return (
    <SectionCard title="Audit" description={DESCRIPTION}>
      <SettingRow
        label={retention?.label ?? 'Audit retention (days)'}
        note={active ? RETENTION_DESCRIPTION : `${RETENTION_DESCRIPTION} ${SETTINGS_NEED_ACTIVE}`}
        value={
          <TruncatedText
            value={retention ? settingValueLabel(retention) : 'Not set'}
            maxWidth="100%"
            variant="body1"
          />
        }
        actions={
          active ? (
            <PlatformSettingActions
              tenantId={tenantId}
              days={retention?.value ?? null}
              reset={retention !== undefined && !retention.isDefault}
              contextOrganisationId={resolved?.context.organization.id}
            />
          ) : undefined
        }
      />
    </SectionCard>
  );
}
