import type { Metadata } from 'next';
import Box from '@mui/material/Box';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageHeader } from '@/components/shell/page-header';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { accountingCapabilities } from '@/modules/accounting/accounting-capabilities';
import { CapabilitiesCard } from '@/modules/accounting/components/capabilities-card';

export const metadata: Metadata = { title: 'Accounting' };

/** Accounting overview: what the holder can do in the selected context, from permissions alone. */
export default async function AccountingOverviewPage() {
  const selected = await getCurrentContextProfile();
  const capabilities =
    selected.kind === 'resolved' ? accountingCapabilities(permissionHolder(selected.profile)) : [];
  return (
    <>
      <PageHeader
        eyebrow={accountingWorkspace.name}
        title="Accounting"
        description="Your accounting workspace: the chart, journals, periods and reports open here as they ship."
      />
      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <CapabilitiesCard capabilities={capabilities} />
      </Box>
    </>
  );
}
