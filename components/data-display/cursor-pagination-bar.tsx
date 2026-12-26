'use client';

import TablePagination from '@mui/material/TablePagination';
import { useSearchParams } from 'next/navigation';
import { parseCursorPaging } from '@/lib/api/cursor-paging';
import { PAGE_SIZES } from '@/lib/api/paging';
import { useCursorNavigation } from './use-cursor-navigation';
import { useListNavigationPending } from './use-list-navigation';

interface CursorPaginationBarProps {
  /** The cursor the backend returned for the next page, `null` on the last page. */
  nextCursor: string | null;
  /** Rows on the current page. */
  shown: number;
  /** Size used when the URL has no `size` (the list's own default). */
  defaultSize?: number;
  /** The page refused the URL's cursor and rendered the first page: treat the URL as page one. */
  restart?: boolean;
  /**
   * The URL carries one cursor and no trail (R7, the account ledger): "Go to first page" replaces
   * Previous, and Next sets the cursor without growing a trail.
   */
  withoutTrail?: boolean;
  /**
   * A page may hold fewer rows than its size and still have a next one, so how many rows came before
   * can't be told from the page: the label counts this page alone.
   */
  sparse?: boolean;
}

/** Keyset (cursor) equivalent of `TablePaginationBar`, with the same control: writes `size`, `cursor` and `trail` to the URL. */
export function CursorPaginationBar({
  nextCursor,
  shown,
  defaultSize = PAGE_SIZES[0],
  restart = false,
  withoutTrail = false,
  sparse = false,
}: CursorPaginationBarProps) {
  const { size, cursor: urlCursor, trail } = parseCursorPaging(useSearchParams(), defaultSize);
  const cursor = restart ? null : urlCursor;
  const pending = useListNavigationPending();
  const { next, nextWithoutTrail, previous, first, setSize } = useCursorNavigation();
  const pageIndex = pageIndexOf(cursor, trail);

  return (
    <TablePagination
      component="nav"
      aria-label="Pagination"
      aria-busy={pending}
      // A keyset list has no total; whether there is a next page is the cursor's to say.
      count={-1}
      page={pageIndex ?? 1}
      rowsPerPage={size}
      rowsPerPageOptions={[...PAGE_SIZES]}
      showFirstButton={withoutTrail}
      labelDisplayedRows={() =>
        rowsLabel(sparse ? null : pageIndex, size, shown, nextCursor !== null)
      }
      onPageChange={(_event, target) => {
        // Ignored rather than disabled while a page loads: a disabled button drops the focus.
        if (pending) return;
        if (target === 0 && withoutTrail) first();
        else if (target < (pageIndex ?? 1)) previous();
        else if (nextCursor !== null) {
          // A restart needs no reset here: the cursor is overwritten and the trail dropped either way.
          if (withoutTrail) nextWithoutTrail(nextCursor);
          else next(nextCursor, restart);
        }
      }}
      onRowsPerPageChange={(event) => {
        setSize(Number(event.target.value));
      }}
      slots={withoutTrail ? { actions: { previousButton: NoButton } } : undefined}
      slotProps={{ actions: { nextButton: { disabled: nextCursor === null } } }}
      sx={{ borderTop: 1, borderColor: 'divider' }}
    />
  );
}

/** Without a trail there is no step back, so the bar has no Previous button. */
function NoButton() {
  return null;
}

/**
 * The 0-based page the URL is on, or `null` when it can't be known: the trail reaches back to the
 * first page (`''`) only until it is dropped (`TRAIL_MAX`), and a list without one never says.
 */
function pageIndexOf(cursor: string | null, trail: readonly string[]): number | null {
  if (cursor === null) return 0;
  return trail[0] === '' ? trail.length : null;
}

function rowsLabel(pageIndex: number | null, size: number, shown: number, more: boolean): string {
  if (pageIndex === null || shown === 0) return `Showing ${shown}`;
  const from = pageIndex * size + 1;
  const to = pageIndex * size + shown;
  return `${from}–${to} of ${more ? `more than ${to}` : to}`;
}
