import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import { PAGE_GAP, PageStack } from './page-stack';

/** The shapes a page can load in (docs/ui-patterns.md). */
export type SkeletonShape = 'list' | 'record' | 'form' | 'overview' | 'section';

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

function TitleSkeleton() {
  return (
    <Box sx={{ mb: PAGE_GAP }}>
      <Skeleton variant="text" width={110} />
      <Skeleton variant="rounded" width="min(280px, 70%)" height={32} sx={{ my: 1.5 }} />
      <Skeleton variant="text" width="min(420px, 90%)" />
    </Box>
  );
}

function HeroSkeleton() {
  return (
    <>
      <Skeleton variant="text" width={150} sx={{ mb: 3 }} />
      <Paper
        sx={{
          minHeight: 112,
          px: 5,
          py: 4.5,
          mb: PAGE_GAP,
          display: 'flex',
          gap: 3.75,
          alignItems: 'center',
        }}
      >
        <Skeleton variant="rounded" width={58} height={58} sx={{ flexShrink: 0 }} />
        <Box sx={{ flexGrow: 1 }}>
          <Skeleton variant="text" width={120} />
          <Skeleton variant="rounded" width="min(260px, 70%)" height={26} sx={{ my: 1 }} />
          <Skeleton variant="text" width="min(320px, 90%)" />
        </Box>
      </Paper>
    </>
  );
}

function CardSkeleton({ children }: { children: ReactNode }) {
  return (
    <Paper sx={{ overflow: 'hidden' }}>
      <Box sx={{ px: 4, py: 4, borderBottom: 1, borderColor: 'divider' }}>
        <Skeleton variant="text" width={160} />
      </Box>
      {children}
    </Paper>
  );
}

function TableSkeleton() {
  return (
    <Paper sx={{ overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', gap: 3, px: 4, py: 3.5 }}>
        <Skeleton variant="rounded" width="min(240px, 60%)" height={40} />
        <Skeleton variant="rounded" width={140} height={40} />
      </Box>
      {range(8).map((row) => (
        <Box
          key={row}
          sx={{
            display: 'grid',
            gridTemplateColumns: '2fr 1fr 1fr 1fr',
            gap: 5,
            px: 4,
            py: 3,
            borderTop: 1,
            borderColor: 'divider',
          }}
        >
          <Skeleton variant="text" width="80%" />
          <Skeleton variant="text" width="60%" />
          <Skeleton variant="text" width="70%" />
          <Skeleton variant="text" width="50%" />
        </Box>
      ))}
    </Paper>
  );
}

function PairsSkeleton({ rows, tall = false }: { rows: number; tall?: boolean }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
        gap: 5,
        p: 4,
      }}
    >
      {range(rows).map((row) => (
        <Box key={row}>
          <Skeleton variant="text" width={100} />
          <Skeleton
            variant={tall ? 'rounded' : 'text'}
            width={tall ? '100%' : '70%'}
            height={tall ? 40 : undefined}
          />
        </Box>
      ))}
    </Box>
  );
}

const SHAPES: Record<SkeletonShape, () => ReactNode> = {
  list: () => (
    <>
      <TitleSkeleton />
      <TableSkeleton />
    </>
  ),
  record: () => (
    <>
      <HeroSkeleton />
      <PageStack>
        <CardSkeleton>
          <PairsSkeleton rows={6} />
        </CardSkeleton>
        <CardSkeleton>
          <PairsSkeleton rows={2} />
        </CardSkeleton>
      </PageStack>
    </>
  ),
  form: () => (
    <>
      <TitleSkeleton />
      <CardSkeleton>
        <PairsSkeleton rows={6} tall />
      </CardSkeleton>
    </>
  ),
  overview: () => (
    <>
      <TitleSkeleton />
      <PageStack>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(3, minmax(0, 1fr))' },
            gap: PAGE_GAP,
          }}
        >
          {range(3).map((tile) => (
            <Paper key={tile} sx={{ p: 4 }}>
              <Skeleton variant="text" width="70%" />
              <Skeleton variant="rounded" width="45%" height={28} />
            </Paper>
          ))}
        </Box>
        <CardSkeleton>
          <PairsSkeleton rows={6} />
        </CardSkeleton>
      </PageStack>
    </>
  ),
  section: () => (
    <CardSkeleton>
      <PairsSkeleton rows={6} />
    </CardSkeleton>
  ),
};

/**
 * A page while it loads, in the shape of the page that is coming, so nothing jumps when it
 * arrives. `section` is only the part under a record's tabs. One polite announcement; the blocks
 * themselves say nothing. `app/globals.css` stills the shimmer under `prefers-reduced-motion`.
 */
export function PageSkeleton({ shape }: { shape: SkeletonShape }) {
  return (
    <Box role="status" aria-label="Loading page" data-skeleton={shape}>
      {SHAPES[shape]()}
    </Box>
  );
}
