import type { ElementType } from 'react';
import { canAny, canAnywhere, canTenantWide, type PermissionHolder } from '@/auth/permissions';

export interface WorkspaceNavigationItem {
  href: string;
  label: string;
  icon: ElementType;
  /** Shown when the user holds any of these permission codes; omit for always-visible items. */
  requiresAny?: readonly string[];
  /** The page's read is checked tenant-wide, so only a tenant-wide grant counts (BG-33). */
  tenantWide?: boolean;
  /** The page's read is target-aware (BG-03): a BRANCH grant of a code at any branch counts too,
   * whichever branch is selected, which `heldAtAnyBranch` reports. */
  anyBranch?: boolean;
  /** Addresses of the item's own pages that its `href` does not say: a list at a workspace's root
   * owns its records, but not the workspace's other pages. */
  ownPages?: RegExp;
}

/**
 * An item with no `requiresAny` is always visible; one with `requiresAny: []` is always hidden
 * (`canAny` treats zero required codes as unsatisfied) — a defensive default for a misconfigured
 * registry entry, not a way to intentionally show or hide an item. A server-side holder carries its
 * own BRANCH grants; the client-safe one leaves them out, so there `heldAtAnyBranch` lists the
 * `anyBranch` items' codes held at some branch, which the server worked out.
 */
export function visibleNavigationItems(
  items: readonly WorkspaceNavigationItem[],
  holder: PermissionHolder,
  heldAtAnyBranch: readonly string[] = [],
): WorkspaceNavigationItem[] {
  return items.filter(
    ({ requiresAny, tenantWide, anyBranch }) =>
      !requiresAny ||
      (tenantWide
        ? requiresAny.some((code) => canTenantWide(holder, code))
        : canAny(holder, requiresAny)) ||
      (anyBranch === true &&
        requiresAny.some((code) => canAnywhere(holder, code) || heldAtAnyBranch.includes(code))),
  );
}

export function isNavigationItemActive(pathname: string, href: string): boolean {
  if (pathname === href) {
    return true;
  }

  const hrefSegments = href.split('/').filter(Boolean);
  if (href === '/' || hrefSegments.length <= 1) {
    return false;
  }

  return pathname.startsWith(`${href}/`);
}

/** Whether `pathname` is the item's page, one beneath it, or one of its `ownPages`. */
export function isNavigationItemCurrent(
  pathname: string,
  { href, ownPages }: Pick<WorkspaceNavigationItem, 'href' | 'ownPages'>,
): boolean {
  return isNavigationItemActive(pathname, href) || (ownPages?.test(pathname) ?? false);
}
