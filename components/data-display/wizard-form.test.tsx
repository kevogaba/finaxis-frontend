import type { ComponentProps, SyntheticEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { WizardForm, type WizardStep } from './wizard-form';

const STEPS: WizardStep[] = [
  { label: 'Institution', helper: 'Identity and locale' },
  { label: 'Administrator', helper: 'The first user' },
  { label: 'Review', helper: 'Check everything' },
];

/** The `color` the element's own emotion class declares (computed style would inherit one). */
function ownColor(element: Element) {
  const classes = Array.from(element.classList).map((name) => `.${name}`);
  let color = '';
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      if (rule instanceof CSSStyleRule && classes.includes(rule.selectorText)) {
        color = rule.style.color || color;
      }
    }
  }
  return color;
}

function wizard(active: number, props: Partial<ComponentProps<typeof WizardForm>> = {}) {
  return (
    <WizardForm
      label="Create tenant draft"
      steps={STEPS}
      active={active}
      onSubmit={(event) => {
        event.preventDefault();
      }}
      onBack={vi.fn()}
      cancelHref="/platform-admin/tenants"
      submitLabel="Create draft"
      pending={false}
      {...props}
    >
      <input aria-label="Field" />
    </WizardForm>
  );
}

describe('WizardForm', () => {
  it('renders the themed stepper, marking the current step and the completed ones', () => {
    renderWithProviders(wizard(1));

    const list = screen.getByRole('list');
    // The theme's wrapping row of cells (jsdom resolves emotion's base rules; how many cells share
    // a row depends on layout, which e2e/text-resize.spec.ts measures).
    expect(getComputedStyle(list).display).toBe('flex');
    expect(getComputedStyle(list).flexWrap).toBe('wrap');
    const items = within(list).getAllByRole('listitem');
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).toHaveTextContent('Institution (completed)');
    expect(items[2]).not.toHaveTextContent('(completed)');
    expect(screen.getByRole('form', { name: 'Create tenant draft' })).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Administrator' })).toBeInTheDocument();
  });

  it('gives its muted lines the secondary text colour', () => {
    renderWithProviders(wizard(1));

    // The step counter, the stepper caption and the helper under the heading.
    const muted = [screen.getByText('Step 2 of 3'), ...screen.getAllByText('The first user')];
    expect(muted).toHaveLength(3);
    expect(
      muted.map((element) => ownColor(element).includes('--finaxis-palette-text-secondary')),
    ).toEqual([true, true, true]);
  });

  it('offers Back after the first step, Continue until the last, and Cancel back to the list', () => {
    const { rerender } = renderWithProviders(wizard(0));

    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveAttribute('type', 'submit');
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/platform-admin/tenants',
    );

    rerender(wizard(2));
    expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Create draft' })).toHaveAttribute('type', 'submit');
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('moves focus to the new step heading on a step change, never on mount', () => {
    const { rerender } = renderWithProviders(wizard(0));
    expect(screen.getByRole('heading', { level: 2, name: 'Institution' })).not.toHaveFocus();

    rerender(wizard(1));
    expect(screen.getByRole('heading', { level: 2, name: 'Administrator' })).toHaveFocus();
  });

  it('submits and goes back through its callbacks, and locks navigation while pending', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
    });
    const onBack = vi.fn();
    const { rerender } = renderWithProviders(wizard(1, { onSubmit, onBack }));

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);

    rerender(wizard(1, { onSubmit, onBack, pending: true }));
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps the page scroll padding at the action bar wrapped height while mounted, then releases it', () => {
    const { unmount } = renderWithProviders(wizard(0));

    // 140 px: the bar's two-row height on a narrow viewport (114 px) plus a 26 px gap.
    expect(getComputedStyle(document.documentElement).scrollPaddingBottom).toBe('140px');
    unmount();
    // Released: the CSS initial value again.
    expect(getComputedStyle(document.documentElement).scrollPaddingBottom).toBe('auto');
  });

  it('grows the scroll padding with a bar taller than its two rows, never below 140 px', () => {
    // jsdom has no ResizeObserver: a fake keeps each instance, so the test can report the bar's
    // size as a browser would. Only this component observes anything here.
    const instances: { callback: () => void; target: Element | null }[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        callback: () => void;
        target: Element | null = null;
        constructor(callback: () => void) {
          this.callback = callback;
          instances.push(this);
        }
        observe(target: Element) {
          this.target = target;
        }
        disconnect() {
          this.target = null;
        }
      },
    );
    try {
      renderWithProviders(wizard(0));
      const continueButton = screen.getByRole('button', { name: 'Continue' });
      const observer = instances.find((instance) => instance.target?.contains(continueButton));
      if (!observer?.target) throw new Error('the action bar is not observed');
      const bar = observer.target;
      const resize = (height: number) => {
        vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue({ height } as DOMRect);
        act(() => {
          observer.callback();
        });
      };
      const padding = () => getComputedStyle(document.documentElement).scrollPaddingBottom;

      // One row (70 px) or two (114 px): the 140 px floor.
      resize(70);
      expect(padding()).toBe('140px');
      resize(114);
      expect(padding()).toBe('140px');
      // Larger text makes the bar's two rows taller: its height plus the 26 px gap.
      resize(158.4);
      expect(padding()).toBe('185px');
      resize(70);
      expect(padding()).toBe('140px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('takes a double-click on Continue as one, so that it never submits the next step too', async () => {
    const onSubmit = vi.fn((event: SyntheticEvent) => {
      event.preventDefault();
    });
    renderWithProviders(wizard(0, { onSubmit }));
    await userEvent.dblClick(screen.getByRole('button', { name: 'Continue' }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});
