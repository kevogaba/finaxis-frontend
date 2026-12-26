import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const {
  admitApplication,
  approveApplication,
  completeChecks,
  rejectApplication,
  returnApplication,
  submitApplication,
  withdrawApplication,
} = vi.hoisted(() => ({
  admitApplication: vi.fn<Act>(),
  approveApplication: vi.fn<Act>(),
  rejectApplication: vi.fn<Act>(),
  returnApplication: vi.fn<Act>(),
  completeChecks: vi.fn<Act>(),
  submitApplication: vi.fn<Act>(),
  withdrawApplication: vi.fn<Act>(),
}));
vi.mock('../act-actions', () => ({
  admitApplication,
  approveApplication,
  completeChecks,
  rejectApplication,
  returnApplication,
  submitApplication,
  withdrawApplication,
}));

const { MemberActionsBar } = await import('./member-actions-bar');

const props = {
  member: { id: 'm-1', rowVersion: 4, displayName: 'Amina Sample' },
  contextOrganisationId: 'org-1',
};

beforeEach(() => vi.clearAllMocks());

describe('MemberActionsBar', () => {
  it('leads to the next section, and keeps the rest in the menu', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <MemberActionsBar
        {...props}
        acts={['withdraw']}
        next={{ id: 'personal', label: 'Add personal details', href: '/x' }}
        links={[{ id: 'data-request', label: 'Record a data request', href: '/r' }]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Add personal details' })).toHaveAttribute(
      'href',
      '/x',
    );
    await user.click(screen.getByRole('button', { name: 'More actions for Amina Sample' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Record a data request',
      'Withdraw application',
    ]);
  });

  it('withdraws with a reason', async () => {
    const user = userEvent.setup();
    withdrawApplication.mockResolvedValue({ ok: true });
    renderWithProviders(<MemberActionsBar {...props} acts={['withdraw']} />);
    await user.click(screen.getByRole('button', { name: 'Withdraw application' }));
    const dialog = within(await screen.findByRole('alertdialog'));
    await user.type(dialog.getByRole('textbox', { name: /Reason/ }), 'They moved away.');
    await user.click(dialog.getByRole('button', { name: 'Withdraw application' }));
    const formData = withdrawApplication.mock.calls[0]?.[1];
    expect(Object.fromEntries(formData ?? new FormData())).toMatchObject({
      memberId: 'm-1',
      rowVersion: '4',
      reason: 'They moved away.',
      contextOrganisationId: 'org-1',
    });
    expect(await screen.findByText('Application withdrawn')).toBeInTheDocument();
  });

  it('submits a complete application once its author confirms', async () => {
    const user = userEvent.setup();
    submitApplication.mockResolvedValue({ ok: true });
    renderWithProviders(<MemberActionsBar {...props} acts={['submit', 'withdraw']} />);
    await user.click(screen.getByRole('button', { name: 'Submit application' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Submit application' }));
    expect(submitApplication.mock.calls[0]?.[1].get('rowVersion')).toBe('4');
    expect(await screen.findByText('Application submitted for checking')).toBeInTheDocument();
  });

  it('completes the checks, in place of leading to them', async () => {
    const user = userEvent.setup();
    completeChecks.mockResolvedValue({ ok: true });
    renderWithProviders(
      <MemberActionsBar
        {...props}
        acts={['complete-checks']}
        next={{ id: 'check', label: 'Check identity numbers', href: '/x' }}
      />,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Complete checks' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Complete checks' }));
    expect(completeChecks.mock.calls[0]?.[1].get('memberId')).toBe('m-1');
    expect(await screen.findByText('Checks completed')).toBeInTheDocument();
  });

  it('approves or rejects, and keeps sending back in the menu', async () => {
    const user = userEvent.setup();
    approveApplication.mockResolvedValue({ ok: true });
    renderWithProviders(<MemberActionsBar {...props} acts={['approve', 'reject', 'return']} />);
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions for Amina Sample' }));
    // One action alone in the menu is still a menu beside two buttons.
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Send back to be corrected',
    ]);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Application approved')).toBeInTheDocument();
  });

  it.each([
    ['reject', 'Reject', rejectApplication, 'Application rejected'],
    ['return', 'Send back to be corrected', returnApplication, 'Application sent back'],
  ] as const)('needs a reason to %s', async (act, label, action, done) => {
    const user = userEvent.setup();
    action.mockResolvedValue({ ok: true });
    renderWithProviders(<MemberActionsBar {...props} acts={[act]} />);
    await user.click(screen.getByRole('button', { name: label }));
    const dialog = within(await screen.findByRole(act === 'reject' ? 'alertdialog' : 'dialog'));
    await user.type(
      dialog.getByRole('textbox', { name: /Reason|corrected/ }),
      'The photo is dark.',
    );
    await user.click(dialog.getByRole('button', { name: /^(Reject|Send back)/ }));
    expect(action.mock.calls[0]?.[1].get('reason')).toBe('The photo is dark.');
    expect(await screen.findByText(done)).toBeInTheDocument();
  });

  it('admits an approved application', async () => {
    const user = userEvent.setup();
    admitApplication.mockResolvedValue({ ok: true });
    renderWithProviders(<MemberActionsBar {...props} acts={['admit', 'withdraw']} />);
    await user.click(screen.getByRole('button', { name: 'Admit as a member' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Admit as a member' }));
    expect(await screen.findByText('Admitted as a member')).toBeInTheDocument();
  });

  it('is nothing where there is nothing to do', () => {
    renderWithProviders(<MemberActionsBar {...props} acts={[]} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
