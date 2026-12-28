import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { EmployerAction, EmployerProposal } from '../employer-rules';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { approve, reject } = vi.hoisted(() => ({ approve: vi.fn<Act>(), reject: vi.fn<Act>() }));
vi.mock('../employer-actions', () => ({
  approveEmployer: approve,
  rejectEmployer: reject,
  withdrawEmployer: vi.fn<Act>(),
  deactivateEmployer: vi.fn<Act>(),
  reactivateEmployer: vi.fn<Act>(),
}));

const { EmployerActionsBar } = await import('./employer-actions-bar');

const ID = '2a000000-0000-4000-8000-000000000001';
const show = (
  actions: readonly EmployerAction[],
  proposal: EmployerProposal | null = null,
  user = userEvent.setup(),
) => {
  renderWithProviders(
    <EmployerActionsBar
      employerId={ID}
      rowVersion={3}
      name="Sample Tea Factory"
      actions={actions}
      proposal={proposal}
      contextOrganisationId="org"
    />,
  );
  return user;
};

describe('EmployerActionsBar', () => {
  it('fills Reactivate beside Edit', () => {
    show(['edit', 'reactivate']);
    expect(screen.getByRole('button', { name: 'Reactivate' })).toHaveClass('MuiButton-contained');
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/members/employers/${ID}/edit`,
    );
  });

  it('keeps Deactivate in the menu, and says what it leads to', async () => {
    const user = show(['edit', 'deactivate']);
    expect(screen.queryByRole('button', { name: 'Deactivate' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'More actions for Sample Tea Factory' }));
    await user.click(screen.getByRole('menuitem', { name: 'Deactivate' }));
    expect(
      await screen.findByText(/Someone else has to approve this. Then no new employment/),
    ).toBeInTheDocument();
  });

  it('keeps the withdrawal in the menu for a proposer who may also decide', async () => {
    const user = show(['approve', 'reject', 'withdraw'], 'CHANGE');
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions for Sample Tea Factory' }));
    await user.click(screen.getByRole('menuitem', { name: 'Withdraw' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Withdraw this change?' }),
    ).toBeInTheDocument();
  });

  it('says what an approval does, and sends the version the page shows', async () => {
    approve.mockResolvedValue({ ok: true });
    const user = show(['approve', 'reject'], 'CHANGE');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve this change?' });
    expect(within(dialog).getByText(/The new details replace the old ones/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Change approved')).toBeInTheDocument();
    const sent = approve.mock.calls[0]?.[1];
    expect(sent?.get('employerId')).toBe(ID);
    expect(sent?.get('rowVersion')).toBe('3');
    expect(sent?.get('contextOrganisationId')).toBe('org');
  });

  it('asks why a registration is rejected', async () => {
    const user = show(['approve', 'reject'], 'REGISTRATION');
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Reject this registration?' });
    expect(within(dialog).getByRole('textbox', { name: /Reason for rejecting/ })).toBeRequired();
  });
});
