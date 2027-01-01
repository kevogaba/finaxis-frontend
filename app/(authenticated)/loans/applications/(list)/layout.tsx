import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import {
  APPLICATIONS_PATH,
  capturesSomewhere,
  decidesSomewhere,
  NEW_APPLICATION_PATH,
  TO_PAY_PATH,
  WAITING_PATH,
} from '@/modules/lending/applications/application-rules';
import { viewsLoans } from '@/modules/lending/loans/loan-rules';

export const metadata: Metadata = { title: 'Loan applications' };

/** Everybody who asked for a loan, in three lists. */
export default async function ApplicationsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsLoans(holder)) {
    return <RecordProblemPage eyebrow="Loans" title="Applications" problem={null} />;
  }
  return (
    <>
      <PageHeader
        eyebrow="Loans"
        title="Applications"
        description="Who asked for a loan, where each application is and who it waits for."
        actions={
          capturesSomewhere(holder) ? (
            <HeaderActions
              subject="applications"
              primary={{ id: 'new', label: 'New application', href: NEW_APPLICATION_PATH }}
            />
          ) : undefined
        }
      />
      <RecordTabs
        label="Applications"
        tabs={[
          { href: APPLICATIONS_PATH, label: 'All applications' },
          ...(decidesSomewhere(holder) ? [{ href: WAITING_PATH, label: 'Waiting for me' }] : []),
          { href: TO_PAY_PATH, label: 'To agree and pay out' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
