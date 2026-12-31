import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { parseBranchCursorQuery } from '@/lib/api/branch-cursor-query';
import { toSearchParams } from '@/lib/api/query-string';
import { BehindList } from '@/modules/members/behind/behind-list';
import { ShareArrearsTable } from '@/modules/shares/buildup/components/share-arrears-table';
import { listShareArrears } from '@/modules/shares/buildup/buildup-service';
import { SHARE_ACCOUNT_VIEW, viewsShareAccounts } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Behind on shares' };

interface BehindOnSharesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The members who are behind with their compulsory shares today, one cursor page at a time. */
export default async function BehindOnSharesPage({ searchParams }: BehindOnSharesPageProps) {
  const query = parseBranchCursorQuery(toSearchParams(await searchParams));
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  return (
    <>
      <PageHeader
        eyebrow="Shares"
        title="Behind on shares"
        description="Members who have passed a date in the by-laws without paying what it asks for. They are written to automatically, once for each date missed."
      />
      {viewsShareAccounts(holder) ? (
        <BehindList
          holder={holder}
          view={SHARE_ACCOUNT_VIEW}
          query={query}
          read={listShareArrears(query)}
          nobody={{
            all: 'Every member has paid what the by-laws ask for by today, or the by-laws set no date.',
            branch: 'Every member of this branch has paid what the by-laws ask for by today.',
          }}
          table={(rows, branchLabel, members) => (
            <ShareArrearsTable rows={rows} branchLabel={branchLabel} members={members} />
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
