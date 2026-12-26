'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import Tab, { tabClasses } from '@mui/material/Tab';
import Tabs, { tabsClasses } from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import type { SxProps, Theme } from '@mui/material/styles';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedChangesGuard } from '@/components/navigation/unsaved-changes';
import { PAGE_GAP } from './page-stack';

/** MUI's tab scroll animation lasts `transitions.duration.standard` (300 ms), plus a margin. */
const SCROLL_ANIMATION_MS = 350;

export interface RecordTab {
  /** A nested route; the record root is the Overview tab. */
  href: string;
  label: string;
}

/** A tab that holds several sections, each a nested route. It opens on the first. */
export interface RecordTabGroup {
  label: string;
  sections: readonly RecordTab[];
  /** How many things in it wait for a decision. */
  waiting?: number;
}

interface RecordTabsProps {
  /** Names the navigation landmark, e.g. `Westlands Branch sections`. */
  label: string;
  tabs: readonly (RecordTab | RecordTabGroup)[];
}

/** The deepest tab whose href is the current path or an ancestor of it (sub-routes keep their
 * tab; the record root — tabs[0], Overview — only matches its own exact path, never an unlisted
 * or hidden sub-route below it). */
function activeTab([root, ...rest]: readonly RecordTab[], pathname: string): string | false {
  if (pathname === root?.href) return root.href;
  let active: string | false = false;
  for (const tab of rest) {
    const matches = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
    if (matches && (active === false || tab.href.length > active.length)) active = tab.href;
  }
  return active;
}

interface LinkTabsProps {
  label: string;
  tabs: readonly (RecordTab & { waiting?: number })[];
  active: string | false;
  /** `true` when the open page is a section of the tab, and has a tab of its own below. */
  current?: 'page' | 'true';
  sx: SxProps<Theme>;
}

/** One row of link tabs, in a landmark of its own. */
function LinkTabs({ label, tabs, active, current = 'page', sx }: LinkTabsProps) {
  const navRef = useRef<HTMLElement>(null);

  // `scrollButtons="auto"` decides whether to add the two 40px scroll buttons only after mount
  // (an IntersectionObserver checks the first/last tab), but MUI's own scroll-into-view already ran
  // by then, sized for a scroller without them (Tabs.js `scrollSelectedIntoView`, gated on
  // `indicatorStyle`, which the buttons' arrival doesn't change). On a full page load that can leave
  // an already-in-view tab pushed back out by the buttons' combined width. Once the scroller's own
  // size settles, nudge the active tab back into view ourselves — by moving only the scroller
  // horizontally: `scrollIntoView` (even with `block: 'nearest'`) can also scroll the page.
  // That animation is still running when the buttons arrive, and writes its stale target on every
  // frame until it ends (`transitions.duration.standard`, 300 ms), undoing the nudge: on a 375 px
  // full load of a four-tab record the strip stayed at scrollLeft 39 of 119. So nudge once more
  // when it is over (350 ms after the scroller's size last changed).
  useEffect(() => {
    if (active === false) return undefined;
    const scroller = navRef.current?.querySelector<HTMLElement>(`.${tabsClasses.scroller}`);
    if (!scroller) return undefined;
    const scrollActiveTabIntoView = () => {
      const tab = scroller.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!tab) return;
      const view = scroller.getBoundingClientRect();
      const rect = tab.getBoundingClientRect();
      if (rect.left < view.left) {
        scroller.scrollLeft -= view.left - rect.left;
      } else if (rect.right > view.right) {
        scroller.scrollLeft += rect.right - view.right;
      }
    };
    let afterAnimation: number | undefined;
    const settle = () => {
      scrollActiveTabIntoView();
      window.clearTimeout(afterAnimation);
      afterAnimation = window.setTimeout(scrollActiveTabIntoView, SCROLL_ANIMATION_MS);
    };
    try {
      const observer = new ResizeObserver(settle);
      observer.observe(scroller);
      return () => {
        observer.disconnect();
        window.clearTimeout(afterAnimation);
      };
    } catch {
      // ponytail: jsdom (unit tests) has no ResizeObserver; every real browser does.
      return undefined;
    }
  }, [active]);

  return (
    <Box component="nav" aria-label={label} ref={navRef} sx={sx}>
      <Tabs value={active} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile>
        {tabs.map((tab) => (
          <Tab
            key={tab.href}
            value={tab.href}
            label={
              tab.waiting ? <WaitingLabel label={tab.label} waiting={tab.waiting} /> : tab.label
            }
            component={NextLink}
            href={tab.href}
            aria-current={tab.href === active ? current : undefined}
          />
        ))}
      </Tabs>
    </Box>
  );
}

/** Its text is the tab's name too, "Changes 1 waiting": a name must hold what is shown (WCAG 2.5.3). */
function WaitingLabel({ label, waiting }: { label: string; waiting: number }) {
  return (
    <span>
      {label}{' '}
      <Chip
        component="span"
        size="small"
        color="warning"
        label={
          <>
            {waiting} <span className="sr-only">waiting</span>
          </>
        }
        sx={{ ml: 1 }}
      />
    </span>
  );
}

/** The second row looks lighter than the first: the open section is a pill, with no line below. */
const SECTION_ROW: SxProps<Theme> = {
  display: { xs: 'none', sm: 'block' },
  mb: PAGE_GAP,
  [`& .${tabsClasses.root}`]: { borderBottom: 0, minHeight: 44 },
  [`& .${tabsClasses.indicator}`]: { display: 'none' },
  [`& .${tabClasses.root}`]: { minHeight: 44, borderRadius: 999 },
  [`& .${tabClasses.root}.${tabClasses.selected}`]: {
    bgcolor: 'status.infoBg',
    color: 'info.main',
  },
};

/** The sections of the open tab as a list, where a row of them would not fit. */
function SectionSelect({ sections, active }: { sections: readonly RecordTab[]; active: string }) {
  const router = useRouter();
  const { guard } = useUnsavedChangesGuard();
  return (
    <TextField
      select
      fullWidth
      label="Section"
      value={active}
      sx={{ display: { xs: 'flex', sm: 'none' }, mb: PAGE_GAP }}
      onChange={(event) => {
        const href = event.target.value;
        guard(() => {
          router.push(href);
        });
      }}
    >
      {sections.map((section) => (
        <MenuItem key={section.href} value={section.href}>
          {section.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

const sectionsOf = (tab: RecordTab | RecordTabGroup): readonly RecordTab[] =>
  'sections' in tab ? tab.sections : [tab];

/**
 * Record sections as link tabs (spec §9): each tab is a nested route — deep-linkable, fetching its
 * own data — while the shared layout renders the hero. Arrow keys move between tabs (MUI Tabs);
 * Enter follows the link. A tab may hold several sections: they are a second row of tabs below it,
 * and on a phone a list.
 */
export function RecordTabs({ label, tabs }: RecordTabsProps) {
  const active = activeTab(tabs.flatMap(sectionsOf), usePathname());
  const open = tabs.find((tab) => sectionsOf(tab).some(({ href }) => href === active));
  const sections = open ? sectionsOf(open) : [];
  const grouped = tabs.some((tab) => 'sections' in tab);
  const nested = open !== undefined && active !== false && sections.length > 1;
  return (
    <>
      <LinkTabs
        label={label}
        tabs={tabs.flatMap((tab) => {
          const [first] = sectionsOf(tab);
          return first
            ? [{ ...first, label: tab.label, waiting: 'waiting' in tab ? tab.waiting : undefined }]
            : [];
        })}
        active={sections[0]?.href ?? false}
        current={nested ? 'true' : 'page'}
        sx={{
          mb: nested ? { xs: PAGE_GAP, sm: 3 } : PAGE_GAP,
          // Groups are few, so that all of them fit on a phone.
          ...(grouped && {
            [`& .${tabClasses.root}`]: { minWidth: { xs: 0, sm: 90 }, px: { xs: 2, sm: 4 } },
          }),
        }}
      />
      {nested && (
        <>
          <LinkTabs label={open.label} tabs={sections} active={active} sx={SECTION_ROW} />
          <SectionSelect sections={sections} active={active} />
        </>
      )}
    </>
  );
}
