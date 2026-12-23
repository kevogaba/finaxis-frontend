'use client';

/**
 * Next.js 16 rejects passing `next/link` directly as a `component` prop from a
 * Server Component into a Client Component (e.g. MUI `Button`/`Link`) — the
 * function reference can't cross that boundary. This client wrapper fixes it, and is where every
 * link in the app asks before leaving unsaved changes (`unsaved-changes.tsx`).
 */
import type { ComponentProps } from 'react';
import Link from 'next/link';
import { useUnsavedChangesGuard } from './unsaved-changes';

export type { LinkProps } from 'next/link';

type NextLinkProps = Omit<ComponentProps<typeof Link>, 'href'> & {
  href: string;
  /** The link's own words say that changes are dropped ("Leave without saving"): don't ask. */
  dropsChanges?: boolean;
};

export default function NextLink({ dropsChanges = false, onNavigate, ...props }: NextLinkProps) {
  const { holdLink } = useUnsavedChangesGuard();
  return (
    <Link
      {...props}
      onNavigate={(event) => {
        onNavigate?.(event);
        const { href, replace, scroll } = props;
        // A link within the page (the skip link) leaves nothing behind.
        if (dropsChanges || href.startsWith('#')) return;
        if (holdLink({ href, replace, scroll })) event.preventDefault();
      }}
    />
  );
}
