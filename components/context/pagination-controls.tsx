import TablePagination from '@mui/material/TablePagination';
import type { BrowserPageMetadata } from '@/auth/context-browser-dto';

interface PaginationControlsProps {
  ariaLabel: string;
  disabled: boolean;
  onPageChange: (page: number) => void;
  page: BrowserPageMetadata;
}

/** Pages a selection list that keeps its state outside the URL. Shown only when there is more. */
export function PaginationControls({
  ariaLabel,
  disabled,
  onPageChange,
  page,
}: PaginationControlsProps) {
  if (!page.hasNext && !page.hasPrevious) {
    return null;
  }

  return (
    <TablePagination
      component="nav"
      aria-label={ariaLabel}
      count={page.totalItems}
      page={page.number}
      rowsPerPage={page.size}
      rowsPerPageOptions={[]}
      disabled={disabled}
      onPageChange={(_event, next) => {
        onPageChange(next);
      }}
      slotProps={{
        // The server's own word on where the list ends.
        actions: {
          previousButton: { disabled: disabled || !page.hasPrevious },
          nextButton: { disabled: disabled || !page.hasNext },
        },
      }}
    />
  );
}
