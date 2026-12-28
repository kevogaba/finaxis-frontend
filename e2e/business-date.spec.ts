import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addCookie, authenticate, CONTEXT_COOKIE_NAME, selectMuiOption } from './support/auth';

/** The URL updates before the RSC payload (and its `h1`) has rendered, so the heading is awaited
 * after the URL, like audit.spec's `enter()`. */
async function enter(page: Page) {
  await page.goto('/admin/business-date');
  await selectMuiOption(page, 'Organisation', /Greenfield/);
  await selectMuiOption(page, 'Branch', /Head Office/);
  await expect(page).toHaveURL(/\/admin\/business-date/);
  await expect(page.getByRole('heading', { level: 1, name: 'Business date' })).toBeVisible();
}

const hero = (page: Page) => page.getByRole('region', { name: 'Current business date' });
const historyRows = (page: Page) =>
  page.getByRole('table', { name: 'Business date history' }).getByRole('row');

async function run(page: Page, action: string, reason?: string) {
  await hero(page).getByRole('button', { name: action, exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (reason) await dialog.getByRole('textbox', { name: 'Reason (optional)' }).fill(reason);
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.describe('business date', () => {
  test('shows the date, status, history, and the app-bar indicator', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    // Positive control for the read-only gating test below: the rail link is scoped to the
    // Administration nav landmark, since an unscoped match would also hit the app-bar chip (its
    // accessible name is "7 Sep 2026 · Business date · Open", a substring match on "Business
    // date").
    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Business date', exact: true }),
    ).toBeVisible();

    await expect(hero(page).getByText('Monday, 7 September 2026')).toBeVisible();
    await expect(hero(page).getByText('Open', { exact: true })).toBeVisible();
    await expect(historyRows(page)).toHaveCount(5); // header + 4
    await expect(
      page.getByRole('banner').getByRole('link', { name: '7 Sep 2026 · Business date · Open' }),
    ).toBeVisible();
  });

  // Layer-07 visual-pass finding: at common back-office widths the chip's plain-string label
  // ellipsized the status word first, leaving colour as the only signal (WCAG 1.4.1). The status
  // must stay fully rendered (not clipped by the label's overflow:hidden ellipsis) at every width
  // where the chip itself is shown (it hides below the `lg` breakpoint, 1200px).
  for (const width of [1200, 1280]) {
    test(`app-bar chip keeps its status word fully visible at ${width}px`, async ({
      context,
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 800 });
      await authenticate(context, testInfo);
      await enter(page);

      const chip = page
        .getByRole('banner')
        .getByRole('link', { name: '7 Sep 2026 · Business date · Open' });
      await expect(chip).toBeVisible();
      const status = chip.getByText('Open', { exact: true });
      await expect(status).toBeVisible();

      const chipBox = await chip.boundingBox();
      const statusBox = await status.boundingBox();
      if (!chipBox || !statusBox) {
        throw new Error('expected bounding boxes for the chip and its status span');
      }
      expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(chipBox.x + chipBox.width + 1);
    });
  }

  test('runs close of business and reopens, each with a fresh request', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    await run(page, 'Start close of business', 'End of day');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Close of business started' }),
    ).toBeVisible();
    await expect(hero(page).getByText('Closing', { exact: true })).toBeVisible();
    await expect(historyRows(page).nth(1)).toContainText('Close of business started');
    await expect(historyRows(page).nth(1)).toContainText('End of day');
    // I3: the trigger button that opened the dialog just unmounted with the whole action set;
    // focus must land on the next available action, never <body>.
    await expect(
      hero(page).getByRole('button', { name: 'Complete close of business', exact: true }),
    ).toBeFocused();

    await run(page, 'Complete close of business');
    await expect(hero(page).getByText('Closed', { exact: true })).toBeVisible();
    // The first action of a closed date is now Open next business date; Reopen stays beside it.
    await expect(
      hero(page).getByRole('button', { name: 'Open next business date', exact: true }),
    ).toBeFocused();

    await run(page, 'Reopen');
    await expect(hero(page).getByText('Open', { exact: true })).toBeVisible();
    await expect(historyRows(page)).toHaveCount(8);
    await expect(
      hero(page).getByRole('button', { name: 'Start close of business', exact: true }),
    ).toBeFocused();
  });

  test('shows readiness, with no warning when every check passes', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    const card = page.getByRole('region', { name: 'Close-of-business readiness' });
    await expect(card.getByText('Ready', { exact: true })).toBeVisible();
    await expect(card.getByText('Business date is open')).toBeVisible();
    await expect(card.getByText('No manual journals waiting for approval')).toBeVisible();
    await expect(card.getByText('backend prose', { exact: false })).toBeHidden();

    await hero(page).getByRole('button', { name: 'Start close of business', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/stay unfinished/)).toHaveCount(0);
  });

  test('names what holds the day open, where to settle it, and offers no way to end it', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-date-not-ready');
    await enter(page);

    const card = page.getByRole('region', { name: 'Close-of-business readiness' });
    await expect(card.getByText('Not ready', { exact: true })).toBeVisible();
    const left = card.getByRole('region', { name: 'Still to do' });
    await expect(left.getByText('2 manual journals waiting for approval')).toBeVisible();
    await expect(left.getByText('1 till still open')).toBeVisible();
    await expect(left.getByText(/no open fiscal period/)).toBeVisible();
    await expect(left.getByRole('link', { name: 'Open tills' })).toHaveAttribute(
      'href',
      '/payments/tills',
    );
    const known = card.getByRole('region', { name: 'Worth knowing' });
    await expect(known.getByText('1 manual journal still in draft')).toBeVisible();
    await expect(known.getByText('1 account outside the limits set')).toBeVisible();

    for (const name of ['Start close of business', 'Advance date']) {
      await expect(hero(page).getByRole('button', { name, exact: true })).toHaveCount(0);
    }
    await expect(
      hero(page).getByRole('button', { name: 'End the day anyway', exact: true }),
    ).toBeVisible();
  });

  test('hides readiness from someone who cannot start close of business', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-date-read-only');
    await enter(page);
    await expect(page.getByRole('region', { name: 'Close-of-business readiness' })).toBeHidden();
  });

  test('opens the next business date from a closed one in one step', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);
    await run(page, 'Start close of business');
    await run(page, 'Complete close of business');
    await expect(hero(page).getByText('Closed', { exact: true })).toBeVisible();

    await hero(page).getByRole('button', { name: 'Open next business date', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Open the next business date' });
    // The day after the closed date is offered, and nothing earlier can be chosen.
    await expect(dialog.getByLabel('New business date')).toHaveValue('2026-09-08');
    await expect(dialog.getByLabel('New business date')).toHaveAttribute('min', '2026-09-08');
    await dialog.getByRole('button', { name: 'Open next business date', exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(hero(page).getByText('Tuesday, 8 September 2026')).toBeVisible();
    await expect(hero(page).getByText('Open', { exact: true })).toBeVisible();
    // A reopen and an advance, newest first.
    await expect(historyRows(page).nth(1)).toContainText('Date advanced');
    await expect(historyRows(page).nth(2)).toContainText('Reopened');
  });

  test('advances to a later date and updates the app bar', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);
    // Through links, as people arrive: a prefetched layout must not keep the old date in the app bar.
    const rail = page.getByRole('navigation', { name: 'Administration' });
    await rail.getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/settings/);
    await rail.getByRole('link', { name: 'Business date', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/business-date/);

    await hero(page).getByRole('button', { name: 'Advance date', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Advance the business date' });
    await expect(dialog.getByLabel('New business date')).toHaveAttribute('min', '2026-09-08');
    await dialog.getByLabel('New business date').fill('2026-09-08');
    await dialog.getByRole('button', { name: 'Advance date', exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(hero(page).getByText('Tuesday, 8 September 2026')).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: /8 Sep 2026/ })).toBeVisible();
  });

  test('goes to context selection when the context expires before a dialog is sent', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);
    const close = 'Start close of business';
    await hero(page).getByRole('button', { name: close, exact: true }).click();
    await addCookie(context, testInfo, CONTEXT_COOKIE_NAME, 'stale-context-token');
    await page.getByRole('dialog').getByRole('button', { name: close, exact: true }).click();

    await expect(page).toHaveURL(/\/select-context\?next=%2Fadmin%2Fbusiness-date$/);
    await expect(page.getByRole('heading', { name: 'Select your context' })).toBeVisible();
    await selectMuiOption(page, 'Organisation', /Greenfield/);
    await selectMuiOption(page, 'Branch', /Head Office/);
    await expect(page).toHaveURL(/\/admin\/business-date$/);
    await expect(hero(page).getByText('Open', { exact: true })).toBeVisible();
  });

  test('retries a busy lock with the same request and records one change', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo, 'business-date-busy');
    await enter(page);

    await hero(page).getByRole('button', { name: 'Start close of business', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Reason (optional)' }).fill('End of day');
    await dialog.getByRole('button', { name: 'Start close of business', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      'Another business date change is in progress',
    );
    // D2: React 19's <form action> auto-resets every uncontrolled field on every submit outcome
    // (requestFormReset) — the retry below must reuse this typed reason, not a blank one.
    await expect(dialog.getByRole('textbox', { name: 'Reason (optional)' })).toHaveValue(
      'End of day',
    );

    await dialog.getByRole('button', { name: 'Start close of business', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(hero(page).getByText('Closing', { exact: true })).toBeVisible();
    await expect(historyRows(page)).toHaveCount(6);
    await expect(historyRows(page).nth(1)).toContainText('End of day');
  });

  // M16 / I1: a genuine dropped connection, distinct from the fake API's simulated 409 lock above
  // — the backend commits for real on the first attempt, but the browser never sees the response.
  test('recovers from a dropped connection after the backend already committed, without duplicating the change', async ({
    context,
    page,
  }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    // Lets the real POST reach the fake API (so it commits for real), then aborts the browser's
    // own connection to it. Only the first Server Action POST (identified by its Next-Action
    // header); the retry and every RSC-refresh GET to the same URL go through untouched.
    let intercepted = false;
    await page.route('**/admin/business-date*', async (route) => {
      const request = route.request();
      if (!intercepted && request.method() === 'POST' && request.headers()['next-action']) {
        intercepted = true;
        await route.fetch();
        await route.abort();
        return;
      }
      await route.continue();
    });

    await hero(page).getByRole('button', { name: 'Start close of business', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Reason (optional)' }).fill('End of day');
    await dialog.getByRole('button', { name: 'Start close of business', exact: true }).click();

    await expect(dialog.getByRole('alert')).toContainText("couldn't confirm this change");
    await expect(dialog.getByRole('textbox', { name: 'Reason (optional)' })).toHaveValue(
      'End of day',
    );

    await dialog.getByRole('button', { name: 'Start close of business', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(hero(page).getByText('Closing', { exact: true })).toBeVisible();
    // The retry's identical idempotency key must replay the already-committed change, not repeat
    // it: exactly one new row (header + 4 seeded + 1), not two.
    await expect(historyRows(page)).toHaveCount(6);
    await expect(historyRows(page).nth(1)).toContainText('End of day');
  });

  test('keeps the pagination bar under an empty history', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'business-date-no-history');
    await enter(page);

    await expect(page.getByRole('main').getByText('No business date changes yet')).toBeVisible();
    await expect(page.getByRole('combobox', { name: /rows per page/i })).toBeVisible();
  });

  test('hides actions without the mutation permissions', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo, 'business-date-read-only');
    await enter(page);

    await expect(hero(page).getByText('Monday, 7 September 2026')).toBeVisible();
    await expect(hero(page).getByRole('button')).toHaveCount(0);
  });

  test('hydrates the app-bar chip without a mismatch', async ({ context, page }, testInfo) => {
    await authenticate(context, testInfo);
    await enter(page);

    // These listeners catch a mismatch on `next dev` (E2E_DEV_SERVER=1), which words it
    // ("Hydration failed…"). A production build reports nothing at all: React recovers silently by
    // client-rendering the mismatched subtree, so the content check after the reload is what
    // catches it there.
    const hydrationError = /hydrat|Minified React error #(418|419|422|423|425)\b/i;
    const hydrationErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' && hydrationError.test(message.text())) {
        hydrationErrors.push(message.text());
      }
    });
    page.on('pageerror', (error) => {
      if (hydrationError.test(error.message)) hydrationErrors.push(error.message);
    });

    // A full document load, unlike the client navigation enter() ends on, is what hydrates
    // server-rendered HTML — a client-side navigation never re-hydrates anything.
    await page.reload();

    // Deterministic server-HTML check (belt-and-braces alongside the console/pageerror
    // listeners above): page.request shares this context's cookies, and before the fix the
    // Flight payload carries only a client-module reference for the icon, so MUI drops it and the
    // chip's server markup has no icon. Scoped to the chip's own element — the anchor carrying its
    // (unique) accessible name — not a `<header>`…`</header>` tag slice: the indicator is inside a
    // `<Suspense fallback={null}>` (app/(authenticated)/layout.tsx), so its real markup streams in
    // out-of-band, later in the same response, not between those tags — and the hero and the rail
    // link also render a calendar icon, so an unscoped needle would still pass even if the chip's
    // own icon lost SSR. The needle is MUI's chip-icon slot class: a production build carries no
    // `data-testid` on MUI icons (MUI adds those in development only).
    const pageHtml = await (await page.request.get('/admin/business-date')).text();
    const chipName = pageHtml.indexOf('aria-label="7 Sep 2026 · Business date · Open"');
    expect(chipName).toBeGreaterThan(-1);
    const chipHtml = pageHtml.slice(
      pageHtml.lastIndexOf('<a', chipName),
      pageHtml.indexOf('</a>', chipName),
    );
    expect(chipHtml).toMatch(/<svg [^>]*class="[^"]*\bMuiChip-icon\b/);

    const chip = page
      .getByRole('banner')
      .getByRole('link', { name: '7 Sep 2026 · Business date · Open' });
    await expect(chip).toBeVisible();
    // The production signal of a mismatch: the hydrated chip no longer says what the server sent,
    // because React replaced the server's markup with its own client render. The server's text is
    // read by the browser's own HTML parser (inert: a parsed document runs nothing), not by
    // stripping tags by hand.
    const serverText = await page.evaluate(
      (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent,
      chipHtml,
    );
    expect(await chip.textContent()).toBe(serverText);

    // Prove hydration actually ran (not just that the server HTML rendered).
    await hero(page).getByRole('button', { name: 'Start close of business', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    expect(hydrationErrors).toEqual([]);
  });

  // Layer a11y gate: light and dark, both at desktop and 375px, like audit.spec's own matrix
  // ('audit accessibility'). Each case scans the page, opens the dialog, and scans again.
  test.describe('business date accessibility', () => {
    const AXE_VIEWPORTS = [
      { label: 'desktop', width: 1280, height: 800, scenario: 'default' as const },
      { label: '375px', width: 375, height: 812, scenario: 'long-names' as const },
      // The readiness card's longest rows, and the request to end the day anyway, at the narrowest width.
      {
        label: '375px, not ready',
        width: 375,
        height: 812,
        scenario: 'business-date-not-ready' as const,
      },
    ];

    for (const colorScheme of ['light', 'dark'] as const) {
      for (const viewport of AXE_VIEWPORTS) {
        test(`has no serious or critical accessibility violations (${colorScheme}, ${viewport.label})`, async ({
          context,
          page,
        }, testInfo) => {
          // Set scheme and viewport before navigating: InitColorSchemeScript reads matchMedia on
          // load, so a scheme set after goto would scan whatever scheme the page booted into.
          await page.emulateMedia({ colorScheme });
          await page.setViewportSize(viewport);
          await authenticate(context, testInfo, viewport.scenario);
          await enter(page);

          await expect(page.locator('html')).toHaveClass(new RegExp(colorScheme));
          await expect(page).toHaveTitle(/.+/);

          if (viewport.width === 375) {
            expect(
              await page.evaluate(
                () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
              ),
            ).toBe(false);
          }

          const pageResults = await new AxeBuilder({ page }).analyze();
          expect(
            pageResults.violations.filter((violation) =>
              ['serious', 'critical'].includes(violation.impact ?? ''),
            ),
          ).toEqual([]);

          await hero(page)
            .getByRole('button', { name: /^(Start close of business|End the day anyway)$/ })
            .click();
          const dialog = page.getByRole('dialog');
          await expect(dialog).toBeVisible();
          // MUI's Fade sets `opacity` directly on the dialog's transition container (not the
          // dialog paper); axe blends ancestor opacity into color-contrast, so scanning mid-fade
          // can intermittently report a false contrast violation on the submit button (same
          // mechanism as context.spec.ts's context-overlays matrix).
          await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');

          const dialogResults = await new AxeBuilder({ page }).analyze();
          expect(
            dialogResults.violations.filter((violation) =>
              ['serious', 'critical'].includes(violation.impact ?? ''),
            ),
          ).toEqual([]);
        });
      }
    }
  });
});
