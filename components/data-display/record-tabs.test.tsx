import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { tabsClasses } from '@mui/material/Tabs';
import { renderWithProviders } from '@/test/test-utils';
import { RecordTabs } from './record-tabs';

let pathname = '/admin/branches/b1/users';
const push = vi.fn();
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return { ...actual, usePathname: () => pathname, useRouter: () => ({ push }) };
});

const TABS = [
  { href: '/admin/branches/b1', label: 'Overview' },
  { href: '/admin/branches/b1/users', label: 'Users' },
  { href: '/admin/branches/b1/audit', label: 'Audit' },
];

describe('RecordTabs', () => {
  it('renders deep-linkable tabs inside a named navigation landmark', () => {
    pathname = '/admin/branches/b1/users';
    renderWithProviders(<RecordTabs label="Westlands Branch sections" tabs={TABS} />);

    expect(
      screen.getByRole('navigation', { name: 'Westlands Branch sections' }),
    ).toBeInTheDocument();
    const users = screen.getByRole('tab', { name: 'Users' });
    expect(users).toHaveAttribute('href', '/admin/branches/b1/users');
    expect(users).toHaveAttribute('aria-selected', 'true');
    expect(users).toHaveAttribute('aria-current', 'page');
    const overview = screen.getByRole('tab', { name: 'Overview' });
    expect(overview).toHaveAttribute('aria-selected', 'false');
    expect(overview).not.toHaveAttribute('aria-current');
  });

  it('keeps the parent tab on a sub-route and selects Overview on the record root', () => {
    pathname = '/admin/branches/b1/users/u9';
    const { unmount } = renderWithProviders(<RecordTabs label="Sections" tabs={TABS} />);
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true');
    unmount();

    pathname = '/admin/branches/b1';
    renderWithProviders(<RecordTabs label="Sections" tabs={TABS} />);
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  });

  it('selects no tab on an unlisted or hidden sub-route below the record root', () => {
    pathname = '/admin/branches/b1/audit';
    renderWithProviders(
      <RecordTabs
        label="Sections"
        tabs={[
          { href: '/admin/branches/b1', label: 'Overview' },
          { href: '/admin/branches/b1/users', label: 'Users' },
        ]}
      />,
    );
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab).toHaveAttribute('aria-selected', 'false');
    }
  });

  describe('with sections in a tab', () => {
    const GROUPED = [
      { href: '/members/m1', label: 'Overview' },
      {
        label: 'Profile',
        sections: [
          { href: '/members/m1/addresses', label: 'Addresses' },
          { href: '/members/m1/identity', label: 'Identity' },
        ],
      },
      {
        label: 'Changes',
        waiting: 2,
        sections: [{ href: '/members/m1/changes', label: 'Details' }],
      },
    ];
    const open = (path: string) => {
      pathname = path;
      return renderWithProviders(<RecordTabs label="Member record sections" tabs={GROUPED} />);
    };

    it('selects the tab that holds the open section, and links each to its first', () => {
      open('/members/m1/identity/i-1');
      const tabs = within(screen.getByRole('navigation', { name: 'Member record sections' }));
      const profile = tabs.getByRole('tab', { name: 'Profile' });
      expect(profile).toHaveAttribute('aria-selected', 'true');
      expect(profile).toHaveAttribute('href', '/members/m1/addresses');
      // The page itself is the section: the tab above only holds it.
      expect(profile).toHaveAttribute('aria-current', 'true');
      const sections = within(screen.getByRole('navigation', { name: 'Profile' }));
      expect(sections.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual([
        'Addresses',
        'Identity',
      ]);
      expect(sections.getByRole('tab', { name: 'Identity' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(sections.getByRole('tab', { name: 'Addresses' })).not.toHaveAttribute('aria-current');
    });

    it('has no second row where a tab is one page', () => {
      open('/members/m1');
      expect(screen.getAllByRole('navigation')).toHaveLength(1);
      expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    });

    it('says how many things wait in a tab', () => {
      open('/members/m1/changes');
      expect(screen.getByRole('tab', { name: 'Changes 2 waiting' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(screen.getAllByRole('navigation')).toHaveLength(1);
    });

    it('offers the sections as a list on a phone', async () => {
      const user = userEvent.setup();
      open('/members/m1/addresses');
      const section = screen.getByRole('combobox', { name: 'Section', hidden: true });
      expect(section).toHaveTextContent('Addresses');
      await user.click(section);
      await user.click(await screen.findByRole('option', { name: 'Identity' }));
      expect(push).toHaveBeenCalledWith('/members/m1/identity');
    });
  });

  it("nudges the selected tab back into view once the scroller's own size settles", () => {
    // Regression for the scroll-buttons-arrive-late bug (index item 1, 375px full page load): MUI
    // scrolls the selected tab into view before `scrollButtons="auto"` decides to add its two 40px
    // buttons, which can then push an already-visible tab back out. jsdom has neither
    // `ResizeObserver` nor `scrollIntoView`, so both are stubbed to observe the wiring. Tabs observes
    // each tab child, and since MUI 9.5 also the scroller itself (it re-scrolls the selected tab on
    // resize), so the fake tracks every instance. Tabs' effects run before this component's, so ours
    // is the last instance observing the scroller, not the first.
    pathname = '/admin/branches/b1/audit';
    const instances: { callback: () => void; observe: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        callback: () => void;
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
        constructor(callback: () => void) {
          this.callback = callback;
          instances.push(this);
        }
      },
    );
    // jsdom has no scrollIntoView implementation at all (unlike the DOM lib types, which declare it
    // unconditionally), so it needs a stub before it can be spied on below.
    Element.prototype.scrollIntoView = () => undefined;

    renderWithProviders(<RecordTabs label="Sections" tabs={TABS} />);

    const ours = instances.findLast((instance) => {
      const target = instance.observe.mock.calls[0]?.[0] as HTMLElement | undefined;
      return target?.classList.contains(tabsClasses.scroller) === true;
    });
    expect(ours).toBeDefined();

    // The selected tab overflows the scroller's right edge by 30px: only the scroller moves, by
    // exactly that much — never scrollIntoView, which can also scroll the page vertically.
    const audit = screen.getByRole('tab', { name: 'Audit' });
    const scroller = document.querySelector<HTMLElement>(`.${tabsClasses.scroller}`);
    if (!scroller) throw new Error('No tab scroller rendered');
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 0, 295, 48));
    vi.spyOn(audit, 'getBoundingClientRect').mockReturnValue(new DOMRect(285, 0, 80, 48));
    scroller.scrollLeft = 100;
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    ours?.callback();

    expect(scroller.scrollLeft).toBe(130);
    expect(scrollIntoView).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  describe("after MUI's own scroll animation (gate finding M1)", () => {
    // MUI's scroll-into-view animation is already running when the scroll buttons arrive, and it
    // writes its stale target on every frame for about 300 ms: a nudge made while it runs is undone
    // (375 px full load of an institution's Users tab: scrollLeft 119 set at 1080 ms, then 39
    // written every frame). So the nudge is repeated once the animation has finished.
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    });

    /** The same stubs as above, with the selected Audit tab overflowing the scroller by 30 px. */
    function renderOverflowing() {
      pathname = '/admin/branches/b1/audit';
      const instances: { callback: () => void; observe: ReturnType<typeof vi.fn> }[] = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          callback: () => void;
          observe = vi.fn();
          unobserve = vi.fn();
          disconnect = vi.fn();
          constructor(callback: () => void) {
            this.callback = callback;
            instances.push(this);
          }
        },
      );
      Element.prototype.scrollIntoView = () => undefined;
      vi.useFakeTimers();

      const view = renderWithProviders(<RecordTabs label="Sections" tabs={TABS} />);
      // Last, as above: MUI's own scroller observer comes first.
      const ours = instances.findLast((instance) => {
        const target = instance.observe.mock.calls[0]?.[0] as HTMLElement | undefined;
        return target?.classList.contains(tabsClasses.scroller) === true;
      });
      const scroller = document.querySelector<HTMLElement>(`.${tabsClasses.scroller}`);
      if (!ours || !scroller) throw new Error('No tab scroller observed');
      vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 0, 295, 48));
      vi.spyOn(screen.getByRole('tab', { name: 'Audit' }), 'getBoundingClientRect').mockReturnValue(
        new DOMRect(285, 0, 80, 48),
      );
      scroller.scrollLeft = 100;
      return {
        ...view,
        scroller,
        resize: () => {
          ours.callback();
        },
      };
    }

    it('nudges again once the animation is over, undoing what it wrote', () => {
      const { scroller, resize } = renderOverflowing();

      resize();
      expect(scroller.scrollLeft).toBe(130);

      // MUI's animation then writes its own (stale) target.
      scroller.scrollLeft = 100;
      vi.advanceTimersByTime(349);
      expect(scroller.scrollLeft).toBe(100);
      vi.advanceTimersByTime(1);
      expect(scroller.scrollLeft).toBe(130);
    });

    it('nudges once per settled resize, not once per resize', () => {
      const { scroller, resize } = renderOverflowing();

      resize();
      vi.advanceTimersByTime(200);
      scroller.scrollLeft = 100;
      resize();
      scroller.scrollLeft = 100;
      // The first resize's timer would fire at 350; the second's replaced it, so it fires at 550.
      vi.advanceTimersByTime(200);
      expect(scroller.scrollLeft).toBe(100);
      vi.advanceTimersByTime(150);
      expect(scroller.scrollLeft).toBe(130);
    });

    it('leaves nothing scheduled behind when it unmounts', () => {
      const { scroller, resize, unmount } = renderOverflowing();

      resize();
      scroller.scrollLeft = 100;
      unmount();
      vi.advanceTimersByTime(1000);

      expect(scroller.scrollLeft).toBe(100);
    });
  });
});
