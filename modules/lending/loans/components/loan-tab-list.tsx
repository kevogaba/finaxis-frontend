import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import type { Loaded } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith } from '@/lib/api/query-string';
import type { Page } from '@/lib/api/wire';

interface LoanTabListProps<Item> {
  title: string;
  description: string;
  /** The tab's address, and its query, for a page past the end. */
  path: string;
  query: URLSearchParams;
  read: Loaded<Page<Item>>;
  empty: { title: string; description: string };
  toolbar?: ReactNode;
  children: (items: readonly Item[]) => ReactNode;
}

/** One paginated list on a tab of a loan's record. Server Component. */
export function LoanTabList<Item>({
  title,
  description,
  path,
  query,
  read,
  empty,
  toolbar,
  children,
}: LoanTabListProps<Item>) {
  const lastPage = read.ok ? lastPageIfPastEnd(read.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(path, query, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  return (
    <ListNavigationProvider>
      <SectionCard title={title} description={description}>
        {toolbar}
        <ListNavigationProgress />
        <ListBusyRegion>
          {!read.ok ? (
            <ErrorState problem={read.problem} />
          ) : read.value.items.length === 0 ? (
            <EmptyState {...empty} />
          ) : (
            <>
              {children(read.value.items)}
              <TablePaginationBar page={read.value.page} />
            </>
          )}
        </ListBusyRegion>
      </SectionCard>
    </ListNavigationProvider>
  );
}
