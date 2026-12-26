import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { actions, pathname } = vi.hoisted(() => ({
  actions: {
    withdrawExit: vi.fn<Act>(),
    completeExit: vi.fn<Act>(),
    approveWithdrawal: vi.fn<Act>(),
    rejectWithdrawal: vi.fn<Act>(),
    takeBackWithdrawal: vi.fn<Act>(),
  },
  pathname: vi.fn(() => '/members/m-1/exits'),
}));
vi.mock('../exit-actions', () => actions);
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: pathname,
}));

const { ExitHeader } = await import('./exit-header');

const props = {
  member: { id: 'm-1', rowVersion: 7, displayName: 'Nuru Example' },
  exit: {
    id: 'e-1',
    kind: 'VOLUNTARY',
    rowVersion: 3,
    daysRemaining: 12,
    previousStatus: 'DORMANT',
  },
  contextOrganisationId: 'org-1',
};
const sent = (act: (typeof actions)['withdrawExit']) =>
  Object.fromEntries(act.mock.calls[0]?.[1] ?? []);

beforeEach(() => {
  vi.clearAllMocks();
  pathname.mockReturnValue('/members/m-1/exits');
  for (const act of Object.values(actions)) act.mockResolvedValue({ ok: true });
});

describe('ExitHeader', () => {
  it('keeps the record’s own actions on every other tab', () => {
    pathname.mockReturnValue('/members/m-1');
    renderWithProviders(
      <ExitHeader {...props} acts={['withdraw']}>
        <button type="button">The record’s own</button>
      </ExitHeader>,
    );
    expect(screen.getByRole('button', { name: 'The record’s own' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw exit' })).toBeNull();
  });

  it('still offers the status change this person could ask for', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ExitHeader
        {...props}
        exit={null}
        acts={[]}
        recordHref="/members/m-1/exits/new"
        statusAsk="SUSPEND"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'More actions for Nuru Example' }));
    await user.click(screen.getByRole('menuitem', { name: 'Suspend member' }));
    expect(screen.getByRole('dialog', { name: 'Ask to suspend this member?' })).toBeInTheDocument();
  });

  it('withdraws at once while the notice runs', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ExitHeader {...props} acts={['withdraw']} />);
    await user.click(screen.getByRole('button', { name: 'Withdraw exit' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Withdraw this exit?' });
    expect(dialog).toHaveTextContent('The member is dormant again at once');
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'They stay.');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw exit' }));
    await waitFor(() => {
      expect(actions.withdrawExit).toHaveBeenCalledOnce();
    });
    expect(sent(actions.withdrawExit)).toMatchObject({
      memberId: 'm-1',
      exitId: 'e-1',
      rowVersion: '3',
      reason: 'They stay.',
    });
  });

  it('says that somebody else decides once the notice has ended', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ExitHeader {...props} exit={{ ...props.exit, daysRemaining: 0 }} acts={['withdraw']} />,
    );
    await user.click(screen.getByRole('button', { name: 'Withdraw exit' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('somebody else has to approve');
  });

  it('offers the decision on a withdrawal that waits', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ExitHeader {...props} acts={['approve-withdrawal', 'reject-withdrawal']} />,
    );
    expect(screen.getByRole('button', { name: 'Reject withdrawal' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve withdrawal' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve this withdrawal?' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve withdrawal' }));
    await waitFor(() => {
      expect(actions.approveWithdrawal).toHaveBeenCalledOnce();
    });
  });

  it('records the next exit when none is open', () => {
    renderWithProviders(<ExitHeader {...props} exit={null} acts={[]} recordHref="/new" />);
    expect(screen.getByRole('link', { name: 'Record an exit' })).toHaveAttribute('href', '/new');
  });

  it('completes an exit, saying what that ends', async () => {
    const user = userEvent.setup();
    const shown = renderWithProviders(<ExitHeader {...props} acts={['complete', 'withdraw']} />);
    await user.click(screen.getByRole('button', { name: 'Complete exit' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Complete this exit?' });
    expect(dialog).toHaveTextContent('This can’t be undone');
    expect(dialog).not.toHaveTextContent('nominees');
    await user.click(within(dialog).getByRole('button', { name: 'Complete exit' }));
    await waitFor(() => {
      expect(sent(actions.completeExit)).toMatchObject({ exitId: 'e-1', rowVersion: '3' });
    });
    shown.unmount();

    renderWithProviders(
      <ExitHeader {...props} exit={{ ...props.exit, kind: 'DECEASED' }} acts={['complete']} />,
    );
    await user.click(screen.getByRole('button', { name: 'Complete exit' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('nominees are asked to contact');
  });
});
