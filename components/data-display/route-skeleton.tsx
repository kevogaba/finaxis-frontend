'use client';

import { usePathname } from 'next/navigation';
import { PageSkeleton, type SkeletonShape } from './page-skeletons';

/** Last path segments that open a form rather than a record. */
const FORM_SEGMENTS: readonly string[] = [
  'new',
  'edit',
  'move',
  'amend',
  'import',
  'lines',
  'submit',
  'request',
  'reporting-lines',
  'preview',
  'dry-run',
  'find',
  'withdraw',
  'pay',
  'pay-owed',
  'transfer',
  'count',
  'place',
  'term-end',
  'end-early',
  'minute',
];

/** The shape of the page at `pathname`, in a section whose own page is `base`. */
export function shapeFor(
  pathname: string,
  base: string,
  root: SkeletonShape,
  tabs: readonly string[] = [],
): SkeletonShape {
  if (pathname === base || tabs.includes(pathname)) return root;
  const last = pathname.slice(pathname.lastIndexOf('/') + 1);
  // `/edit/<section>`: a record whose sections each have a form of their own.
  return FORM_SEGMENTS.includes(last) || pathname.includes('/edit/') ? 'form' : 'record';
}

/**
 * A section's `loading.tsx`. Next shows a section's loading file for every page beneath it too, so
 * this picks the shape from the address: the section's own page, a form or a record.
 */
export function RouteSkeleton({
  base,
  root = 'list',
  tabs,
}: {
  base: string;
  root?: SkeletonShape;
  /** The addresses of the section's other tabs, which load in the same shape as `base`. */
  tabs?: readonly string[];
}) {
  return <PageSkeleton shape={shapeFor(usePathname(), base, root, tabs)} />;
}
