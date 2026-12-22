import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { MarketHolidayForm } from '@/modules/platform-administration/market-holidays/components/market-holiday-form';

export const metadata: Metadata = { title: 'Add a market holiday' };

const LIST = '/platform-admin/market-holidays';

/**
 * Adds a market holiday. The form is shown only to a holder of `market_holiday.manage` (with its
 * view), tenant-wide, as the platform checks it; anyone else gets the forbidden state with no form.
 */
export default async function NewMarketHolidayPage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const canManage = canAllTenantWide(holder, withViews(['market_holiday.manage']));

  return (
    <>
      <PageHeader
        eyebrow="Platform administration"
        title="Add a market holiday"
        description="Add a public holiday for one market, with the notice that makes it a holiday."
      />
      <Paper>
        {canManage ? (
          <MarketHolidayForm
            contextOrganisationId={resolved?.context.organization.id}
            listHref={LIST}
          />
        ) : (
          <ForbiddenState />
        )}
      </Paper>
    </>
  );
}
