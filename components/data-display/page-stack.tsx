import type { ReactNode } from 'react';
import Box from '@mui/material/Box';

/** The one vertical gap between a page's blocks: 5 × 4 px = 20 px (docs/ui-patterns.md). */
export const PAGE_GAP = 5;

/**
 * Everything under a page's header (or its tabs): cards, notices and tables, each {@link PAGE_GAP}
 * apart. The header and the tabs bring the same gap below themselves, so a page sets no vertical
 * margin of its own. Server-Component-safe.
 */
export function PageStack({ children }: { children: ReactNode }) {
  return (
    <Box
      data-page-stack=""
      sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: PAGE_GAP }}
    >
      {children}
    </Box>
  );
}
