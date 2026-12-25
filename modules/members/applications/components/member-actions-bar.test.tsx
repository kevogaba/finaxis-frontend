import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { completeChecks, submitApplication, withdrawApplication } = vi.hoisted(() => ({
  completeChecks: vi.fn<Act>(),
  submitApplication: vi.fn<Act>(),
  withdrawApplication: vi.fn<Act>(),
}));
vi.mock('../act-actions', () => ({ completeChecks, submitApplication, withdrawApplication }));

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
        dataRequestHref="/r"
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

  it('is nothing where there is nothing to do', () => {
    renderWithProviders(<MemberActionsBar {...props} acts={[]} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
