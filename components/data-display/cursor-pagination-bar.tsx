'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSearchParams } from 'next/navigation';
import { parseCursorPaging } from '@/lib/api/cursor-paging';
import { PAGE_SIZES } from '@/lib/api/paging';
import { useCursorNavigation } from './use-cursor-navigation';
import { useListNavigationPending } from './use-list-navigation';

interface CursorPaginationBarProps {
  /** The cursor the backend returned for the next page, `null` on the last page. */
  nextCursor: string | null;
  /** Rows on the current page, shown as "Showing N". */
  shown: number;
  /** Size used when the URL has no `size` (the list's own default). */
  defaultSize?: number;
  /** The page refused the URL's cursor and rendered the first page: treat the URL as page one. */
  restart?: boolean;
  /**
   * The URL carries one cursor and no trail (R7, the account ledger): Previous becomes "First
   * page", and Next sets the cursor without growing a trail.
   */
  withoutTrail?: boolean;
}

/** Keyset (cursor) equivalent of `TablePaginationBar`: writes `size`, `cursor` and `trail` to the URL. */
export function CursorPaginationBar({
  nextCursor,
  shown,
  defaultSize = PAGE_SIZES[0],
  restart = false,
  withoutTrail = false,
}: CursorPaginationBarProps) {
  const { size, cursor: urlCursor } = parseCursorPaging(useSearchParams(), defaultSize);
  const cursor = restart ? null : urlCursor;
  const pending = useListNavigationPending();
  const { next, nextWithoutTrail, previous, first, setSize } = useCursorNavigation();

  return (
    <Box
      component="nav"
      aria-label="Pagination"
      aria-busy={pending}
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 2,
        px: 2,
        py: 1,
        borderTop: 1,
        borderColor: 'divider',
      }}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Showing {shown}
      </Typography>
      <TextField
        select
        size="small"
        label="Rows per page"
        value={size}
        onChange={(event) => {
          setSize(Number(event.target.value));
        }}
        sx={{ minWidth: 120 }}
      >
        {PAGE_SIZES.map((option) => (
          <MenuItem key={option} value={option}>
            {option}
          </MenuItem>
        ))}
      </TextField>
      {withoutTrail ? (
        <Button variant="outlined" disabled={pending || cursor === null} onClick={first}>
          First page
        </Button>
      ) : (
        <Button variant="outlined" disabled={pending || cursor === null} onClick={previous}>
          Previous page
        </Button>
      )}
      <Button
        variant="outlined"
        disabled={pending || nextCursor === null}
        onClick={() => {
          if (nextCursor === null) return;
          // A restart needs no reset here: the cursor is overwritten and the trail dropped either way.
          if (withoutTrail) nextWithoutTrail(nextCursor);
          else next(nextCursor, restart);
        }}
      >
        Next page
      </Button>
    </Box>
  );
}
