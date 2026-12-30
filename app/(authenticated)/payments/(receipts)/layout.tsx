import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { CHEQUES_PATH, NEW_CHEQUE_PATH } from '@/modules/payments/cheques/cheque-rules';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { viewsReceipts } from '@/modules/payments/payments-permissions';
import {
  RECEIPTS_PATH,
  RECEIVE_PATH,
  recordsReceipts,
} from '@/modules/payments/receipts/receipt-rules';
import { UNIDENTIFIED_PATH } from '@/modules/payments/unidentified/unidentified-rules';
import { UNDO_REQUESTS_PATH } from '@/modules/payments/undoing/undo-rules';

/** Money that came in, the cheques that are not money yet, what nobody recognises, and what somebody
 * asked to undo: one header, a tab for each. */
export default async function ReceiptsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsReceipts(holder)) {
    return (
      <>
        <PageHeader eyebrow={paymentsWorkspace.name} title="Receipts" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={paymentsWorkspace.name}
        title="Receipts"
        description="All money that came in, and what it paid."
        actions={
          recordsReceipts(holder) && (
            <SectionHeaderActions
              subject="receipts"
              tabs={[
                {
                  path: RECEIPTS_PATH,
                  primary: { id: 'record', label: 'Record money received', href: RECEIVE_PATH },
                },
                {
                  path: CHEQUES_PATH,
                  primary: { id: 'cheque', label: 'Record a cheque', href: NEW_CHEQUE_PATH },
                },
              ]}
            />
          )
        }
      />
      <RecordTabs
        label="Receipts"
        tabs={[
          { href: RECEIPTS_PATH, label: 'All receipts' },
          { href: CHEQUES_PATH, label: 'Cheques received' },
          { href: UNIDENTIFIED_PATH, label: 'Unidentified money' },
          { href: UNDO_REQUESTS_PATH, label: 'Undo requests' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
