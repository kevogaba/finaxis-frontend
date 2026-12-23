'use client';

import { usePathname } from 'next/navigation';
import { HeaderActions, type HeaderAction } from './header-actions';

/** One tab's header actions. */
export interface TabHeaderActions {
  /** The tab's own address. */
  path: string;
  primary?: HeaderAction | null;
  secondary?: HeaderAction | null;
  more?: readonly HeaderAction[];
}

/**
 * Header actions for a tabbed section whose header lives in the layout, so it stays put between
 * tabs: shows the actions of the tab at the current address, and nothing at any other.
 */
export function SectionHeaderActions({
  subject,
  tabs,
}: {
  subject: string;
  tabs: readonly TabHeaderActions[];
}) {
  const pathname = usePathname();
  const tab = tabs.find((candidate) => candidate.path === pathname);
  if (!tab) return null;
  return (
    <HeaderActions
      subject={subject}
      primary={tab.primary}
      secondary={tab.secondary}
      more={tab.more}
    />
  );
}
