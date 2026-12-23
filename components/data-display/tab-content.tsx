'use client';

import { Suspense, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { PageSkeleton } from './page-skeletons';

/**
 * What a tabbed record's layout shows under its header and tabs: the open tab, or a skeleton while
 * it loads. The key makes each tab a new boundary, so the skeleton shows at once on a switch.
 *
 * Not a `loading.tsx` beside the layout: Next's link prefetch stores every layout above a loading
 * file as complete, and `refresh()` after a Server Action keeps that copy. The header would go on
 * showing the old status and actions.
 */
export function TabContent({ children }: { children: ReactNode }) {
  return (
    <Suspense key={usePathname()} fallback={<PageSkeleton shape="section" />}>
      {children}
    </Suspense>
  );
}
