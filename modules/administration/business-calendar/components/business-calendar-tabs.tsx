'use client';

import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import NextLink from '@/components/navigation/next-link';
import type { CalendarTab } from '../business-calendar-query';

interface BusinessCalendarTabsProps {
  active: CalendarTab;
  closuresHref: string;
  holidaysHref: string;
}

/**
 * The calendar's two lists as link tabs: the tab is in the URL, so a reload and a shared link keep
 * it. A tab change starts that list at its first page.
 */
export function BusinessCalendarTabs({
  active,
  closuresHref,
  holidaysHref,
}: BusinessCalendarTabsProps) {
  return (
    <Tabs value={active} aria-label="Business calendar lists">
      <Tab value="closures" label="Closures" component={NextLink} href={closuresHref} />
      <Tab value="holidays" label="Holidays" component={NextLink} href={holidaysHref} />
    </Tabs>
  );
}
