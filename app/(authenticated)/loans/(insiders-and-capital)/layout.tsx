import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import {
  CAPITAL_PATH,
  NEW_CAPITAL_PATH,
  proposesCapital,
  viewsCapital,
} from '@/modules/lending/capital/capital-rules';
import {
  INSIDERS_PATH,
  NEW_INSIDER_PATH,
  proposesInsiders,
  viewsInsiders,
} from '@/modules/lending/insiders/insider-rules';

/** What the law asks of a society that lends: who its insiders are, and what it owns. */
export default async function InsidersAndCapitalLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const actions = [
    ...(proposesInsiders(holder)
      ? [
          {
            path: INSIDERS_PATH,
            primary: { id: 'insider', label: 'Add an insider', href: NEW_INSIDER_PATH },
          },
        ]
      : []),
    ...(proposesCapital(holder)
      ? [
          {
            path: CAPITAL_PATH,
            primary: { id: 'capital', label: 'Add core capital', href: NEW_CAPITAL_PATH },
          },
        ]
      : []),
  ];
  return (
    <>
      <PageHeader
        eyebrow="Loans"
        title="Insiders and capital"
        description="What every loan application is checked against, beside the product's own rules."
        actions={
          actions.length > 0 && (
            <SectionHeaderActions subject="insiders and capital" tabs={actions} />
          )
        }
      />
      <RecordTabs
        label="Insiders and capital"
        tabs={[
          ...(viewsInsiders(holder) ? [{ href: INSIDERS_PATH, label: 'Insiders' }] : []),
          ...(viewsCapital(holder) ? [{ href: CAPITAL_PATH, label: 'Core capital' }] : []),
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
