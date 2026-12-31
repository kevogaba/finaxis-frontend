import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { parseBranchCursorQuery } from '@/lib/api/branch-cursor-query';
import { toSearchParams } from '@/lib/api/query-string';
import { listDepositArrears } from '@/modules/deposits/behind/behind-service';
import { DepositArrearsTable } from '@/modules/deposits/behind/components/deposit-arrears-table';
import { viewsAccounts } from '@/modules/deposits/deposits-permissions';
import { familyInfo } from '@/modules/deposits/families';
import { BehindList } from '@/modules/members/behind/behind-list';

export const metadata: Metadata = { title: 'Behind on deposits' };

interface BehindOnDepositsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The members who paid less into their member deposits than earlier months asked for. */
export default async function BehindOnDepositsPage({ searchParams }: BehindOnDepositsPageProps) {
  const query = parseBranchCursorQuery(toSearchParams(await searchParams));
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings"
        title="Behind on deposits"
        description="Members who paid less than earlier months asked for. They are written to automatically, once a month."
      />
      {viewsAccounts(holder, 'bosa') ? (
        <BehindList
          holder={holder}
          view={familyInfo('bosa').accountView}
          query={query}
          read={listDepositArrears(query)}
          nobody={{
            all: 'Every member has paid what the months before this one asked for.',
            branch:
              'Every member of this branch has paid what the months before this one asked for.',
          }}
          table={(rows, branchLabel, members) => (
            <DepositArrearsTable rows={rows} branchLabel={branchLabel} members={members} />
          )}
        />
      ) : (
        <Paper>
          <ForbiddenState />
        </Paper>
      )}
    </>
  );
}
