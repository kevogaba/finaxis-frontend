import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionHeaderActions } from '@/components/data-display/section-header-actions';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { paymentsWorkspace } from '@/modules/payments/payments-module';
import { viewsStatements } from '@/modules/payments/payments-permissions';
import {
  importsStatements,
  NEW_STATEMENT_PATH,
  STATEMENTS_PATH,
} from '@/modules/payments/statements/statement-rules';

/** What the banks and the mobile money services say, beside what the institution recorded. */
export default async function StatementsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!viewsStatements(holder)) {
    return (
      <>
        <PageHeader eyebrow={paymentsWorkspace.name} title="Statements" />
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
        title="Statements"
        description="What the banks and mobile money services say happened, compared with what was recorded."
        actions={
          importsStatements(holder) && (
            <SectionHeaderActions
              subject="statements"
              tabs={[
                {
                  path: STATEMENTS_PATH,
                  primary: { id: 'import', label: 'Import a statement', href: NEW_STATEMENT_PATH },
                },
              ]}
            />
          )
        }
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
