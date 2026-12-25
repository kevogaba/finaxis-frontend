import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { RequestAction } from '../request-rules';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { complete, erase, refuse } = vi.hoisted(() => ({
  complete: vi.fn<Act>(),
  erase: vi.fn<Act>(),
  refuse: vi.fn<Act>(),
}));
vi.mock('../request-actions', () => ({
  completeDataRequest: complete,
  eraseMember: erase,
  refuseDataRequest: refuse,
}));

const { RequestActionsBar } = await import('./request-actions-bar');

const show = (actions: RequestAction[], memberNumber: string | null = null) =>
  renderWithProviders(
    <RequestActionsBar
      requestId="r-1"
      title="Erasure"
      actions={actions}
      subject={{ memberNumber, displayName: 'Omari Example' }}
      contextOrganisationId="org"
    />,
  );

beforeEach(() => vi.clearAllMocks());

describe('RequestActionsBar', () => {
  it('asks how a request ended', async () => {
    const user = userEvent.setup();
    complete.mockResolvedValue({ ok: true });
    show(['complete', 'refuse']);
    await user.click(screen.getByRole('button', { name: 'Complete' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('combobox', { name: /How it ended/ }));
    await user.click(screen.getByRole('option', { name: 'Done in part' }));
    await user.click(dialog.getByRole('button', { name: 'Complete' }));
    const sent = complete.mock.calls[0]?.[1];
    expect(sent?.get('outcome')).toBe('PARTLY_FULFILLED');
    expect(sent?.get('requestId')).toBe('r-1');
  });

  it.each([
    ['GF-000029', /Their member number/, 'Type GF-000029 to confirm.'],
    [null, /Their name/, 'Type Omari Example to confirm.'],
  ])('erases once the approver types %s', async (number, label, help) => {
    const user = userEvent.setup();
    erase.mockResolvedValue({ ok: true });
    show(['erase', 'refuse'], number);
    await user.click(screen.getByRole('button', { name: 'Approve erasure' }));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText(help)).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: label }), number ?? 'Omari Example');
    await user.click(dialog.getByRole('button', { name: 'Approve erasure' }));
    expect(erase.mock.calls[0]?.[1].get('confirmation')).toBe(number ?? 'Omari Example');
  });

  it('offers nothing that is not open to the reader', () => {
    show(['refuse']);
    expect(screen.queryByRole('button', { name: 'Approve erasure' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Refuse' })).toBeInTheDocument();
  });
});
