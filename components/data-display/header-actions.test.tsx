import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import Dialog from '@mui/material/Dialog';
import { renderWithProviders } from '@/test/test-utils';
import { HeaderActions } from './header-actions';

const noop = () => undefined;

describe('HeaderActions', () => {
  it('shows one filled and one outlined button, and the rest in a named menu', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <HeaderActions
        subject="January 2027"
        primary={{ id: 'close', label: 'Close period', onSelect: noop }}
        secondary={{ id: 'request', label: 'Request close', onSelect: noop }}
        more={[
          { id: 'lock', label: 'Lock period', danger: true, onSelect: noop },
          { id: 'tb', label: 'Trial balance', href: '/tb' },
        ]}
      />,
    );

    const more = screen.getByRole('button', { name: 'More actions for January 2027' });
    expect(screen.getAllByRole('button').map((node) => node.textContent)).toEqual([
      'Request close',
      'Close period',
      '',
    ]);
    expect(more).toHaveAttribute('aria-haspopup', 'menu');
    expect(more).toHaveAttribute('aria-expanded', 'false');

    await user.click(more);
    const menu = screen.getByRole('menu', { name: 'More actions for January 2027' });
    // The dangerous action goes last, after a divider, whatever order it came in.
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((node) => node.textContent),
    ).toEqual(['Trial balance', 'Lock period']);
    expect(within(menu).getByRole('separator')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Trial balance' })).toHaveAttribute(
      'href',
      '/tb',
    );
  });

  it('shows a lone menu action as a button, with no menu', () => {
    renderWithProviders(
      <HeaderActions
        subject="Journal 9"
        more={[{ id: 'reverse', label: 'Reverse', danger: true, onSelect: noop }]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Reverse' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /More actions/ })).toBeNull();
  });

  it('renders nothing when there is nothing to do', () => {
    renderWithProviders(<HeaderActions subject="Journal 9" />);
    expect(document.querySelector('[data-header-actions]')).toBeNull();
  });

  it('works by keyboard: Escape closes the menu and returns focus to its button', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(
      <HeaderActions
        subject="Westlands"
        secondary={{ id: 'edit', label: 'Edit', href: '/edit' }}
        more={[{ id: 'suspend', label: 'Suspend', danger: true, onSelect }]}
      />,
    );
    const more = screen.getByRole('button', { name: 'More actions for Westlands' });
    more.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull();
    });
    expect(more).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('returns focus to the menu button when a dialog opened from the menu closes', async () => {
    const user = userEvent.setup();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <HeaderActions
            subject="Westlands"
            secondary={{ id: 'edit', label: 'Edit', href: '/edit' }}
            more={[
              {
                id: 'suspend',
                label: 'Suspend',
                onSelect: () => {
                  setOpen(true);
                },
              },
            ]}
          />
          <Dialog
            open={open}
            onClose={() => {
              setOpen(false);
            }}
          >
            <button type="button">Inside</button>
          </Dialog>
        </>
      );
    }
    renderWithProviders(<Host />);
    await user.click(screen.getByRole('button', { name: 'More actions for Westlands' }));
    await user.click(screen.getByRole('menuitem', { name: 'Suspend' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'More actions for Westlands' })).toHaveFocus();
  });

  it.each([
    ['the next action', true],
    ['the page title', false],
  ])('moves focus to %s when an action removes its own trigger', async (_target, another) => {
    const user = userEvent.setup();
    function Host() {
      const [done, setDone] = useState(false);
      return (
        <main>
          <h1>Westlands</h1>
          <HeaderActions
            subject="Westlands"
            primary={
              done
                ? null
                : {
                    id: 'activate',
                    label: 'Activate',
                    onSelect: () => {
                      setDone(true);
                    },
                  }
            }
            secondary={done && another ? { id: 'edit', label: 'Edit', href: '/edit' } : null}
          />
        </main>
      );
    }
    renderWithProviders(<Host />);
    await user.click(screen.getByRole('button', { name: 'Activate' }));
    expect(
      another
        ? screen.getByRole('link', { name: 'Edit' })
        : screen.getByRole('heading', { name: 'Westlands' }),
    ).toHaveFocus();
  });

  it('leaves the focus alone once an action that kept its trigger is over', async () => {
    const user = userEvent.setup();
    const header = (label: string, shown = true) => (
      <main>
        <h1>Westlands</h1>
        {shown && (
          <HeaderActions
            subject="Westlands"
            primary={{ id: label, label, onSelect: noop }}
            secondary={{ id: 'note', label: 'Add note', onSelect: noop }}
          />
        )}
      </main>
    );
    const { rerender } = renderWithProviders(header('Submit'));
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    rerender(header('Approve'));
    screen.getByRole('button', { name: 'Add note' }).blur();
    rerender(header('Approve', false));
    expect(screen.getByRole('heading', { name: 'Westlands' })).not.toHaveFocus();
  });
});
