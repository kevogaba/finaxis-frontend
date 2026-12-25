import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { recordIdentityCheck } = vi.hoisted(() => ({ recordIdentityCheck: vi.fn<Act>() }));
vi.mock('../verification-actions', () => ({ recordIdentityCheck }));

const { IdentityCheck } = await import('./identity-check');

beforeEach(() => vi.clearAllMocks());

const open = async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <IdentityCheck
      memberId="m-1"
      rowVersion={2}
      identifier={{ id: 'i-1', type: 'NATIONAL_ID' }}
      contextOrganisationId="org-1"
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Check National ID' }));
  return { user, dialog: within(await screen.findByRole('dialog')) };
};

describe('IdentityCheck', () => {
  it('asks for the number on the document, which it never shows', async () => {
    recordIdentityCheck.mockResolvedValue({ ok: true });
    const { user, dialog } = await open();
    expect(dialog.getByText(/Look at the National ID card/)).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: /Number on the document/ }), '30000040');
    await user.click(dialog.getByRole('button', { name: 'Record check' }));
    expect(
      Object.fromEntries(recordIdentityCheck.mock.calls[0]?.[1] ?? new FormData()),
    ).toMatchObject({
      memberId: 'm-1',
      identifierId: 'i-1',
      identifierType: 'NATIONAL_ID',
      rowVersion: '2',
      outcome: 'VERIFIED',
      documentNumber: '30000040',
    });
    expect(await screen.findByText('Check recorded')).toBeInTheDocument();
  });

  it('asks for no number when the document does not match', async () => {
    recordIdentityCheck.mockResolvedValue({ ok: true });
    const { user, dialog } = await open();
    await user.click(dialog.getByRole('radio', { name: /doesn’t match/ }));
    expect(dialog.queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Record check' }));
    expect(recordIdentityCheck.mock.calls[0]?.[1].get('outcome')).toBe('NOT_VERIFIED');
  });
});
