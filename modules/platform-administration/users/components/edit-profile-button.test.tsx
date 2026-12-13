import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { PHONE_HELPER, PROFILE_EDIT_REFUSED } from '../account-rules';
import { EditProfileButton } from './edit-profile-button';

const { updateProfile } = vi.hoisted(() => ({ updateProfile: vi.fn() }));
vi.mock('@/modules/platform-administration/users/account-actions', () => ({
  updateProfile: (...args: unknown[]) => updateProfile(...args) as unknown,
}));

// vitest.config.mts resets no mocks, so each case must start with a clean call count.
beforeEach(() => {
  updateProfile.mockReset();
});

const USER = '17000000-0000-4000-8000-0000000000a7';
const ORG = '00000000-0000-0000-0000-000000000000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function renderButton(phone: string | null = '+254700000000') {
  return renderWithProviders(
    <EditProfileButton
      userId={USER}
      userName="Esi Mensah"
      displayName="Esi Mensah"
      phone={phone}
      contextOrganisationId={ORG}
    />,
  );
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Edit profile' }));
  return screen.getByRole('dialog', { name: "Edit Esi Mensah's profile" });
}

/** The fields the action received on its `call`th submit. */
const submitted = (call: number) => {
  const formData = updateProfile.mock.calls[call]?.[1] as FormData | undefined;
  return Object.fromEntries(formData?.entries() ?? []);
};

describe('EditProfileButton', () => {
  it('opens on the profile as read, with its two fields and no reason', async () => {
    const user = userEvent.setup();
    renderButton();

    const dialog = await openDialog(user);

    expect(within(dialog).getByRole('textbox', { name: /Display name/ })).toHaveValue('Esi Mensah');
    expect(within(dialog).getByRole('textbox', { name: 'Phone' })).toHaveValue('+254700000000');
    expect(within(dialog).getByRole('textbox', { name: 'Phone' })).toHaveAccessibleDescription(
      PHONE_HELPER,
    );
    expect(within(dialog).getAllByRole('textbox')).toHaveLength(2);
  });

  it('opens with an empty phone for an account that has none', async () => {
    const user = userEvent.setup();
    renderButton(null);

    const dialog = await openDialog(user);

    expect(within(dialog).getByRole('textbox', { name: 'Phone' })).toHaveValue('');
  });

  it('posts the fields beside the values it opened with, the key and the organisation', async () => {
    const user = userEvent.setup();
    updateProfile.mockResolvedValue({ ok: true });
    renderButton();

    const dialog = await openDialog(user);
    const name = within(dialog).getByRole('textbox', { name: /Display name/ });
    await user.clear(name);
    await user.type(name, 'Esi Mensah-Odera');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(submitted(0)).toEqual({
      idempotencyKey: expect.stringMatching(UUID) as unknown,
      contextOrganisationId: ORG,
      userId: USER,
      currentDisplayName: 'Esi Mensah',
      currentPhone: '+254700000000',
      displayName: 'Esi Mensah-Odera',
      phone: '+254700000000',
    });
    expect(await screen.findByText('Profile updated')).toBeInTheDocument();
  });

  it('explains a refusal, keeps what was typed and reuses the minted key on retry', async () => {
    const user = userEvent.setup();
    updateProfile
      .mockResolvedValueOnce({
        ok: false,
        formError: PROFILE_EDIT_REFUSED,
        fieldErrors: {},
        code: 'invalid_operation',
        requestId: 'req-3',
      })
      .mockResolvedValueOnce({ ok: true });
    renderButton();

    const dialog = await openDialog(user);
    const phone = within(dialog).getByRole('textbox', { name: 'Phone' });
    await user.clear(phone);
    await user.type(phone, '+254712000140');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      `${PROFILE_EDIT_REFUSED} Reference: req-3`,
    );
    expect(within(dialog).getByRole('textbox', { name: 'Phone' })).toHaveValue('+254712000140');

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateProfile).toHaveBeenCalledTimes(2);
    });
    expect(submitted(1)).toEqual(submitted(0));
    expect(submitted(1)).toMatchObject({ phone: '+254712000140' });
  });

  it('shows a field error under its field', async () => {
    const user = userEvent.setup();
    updateProfile.mockResolvedValue({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { displayName: 'Use 2 to 100 characters.' },
      code: 'validation_failed',
      requestId: null,
    });
    renderButton();

    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const field = await within(dialog).findByRole('textbox', { name: /Display name/ });
    await waitFor(() => {
      expect(field).toHaveAccessibleDescription('Use 2 to 100 characters.');
    });
    expect(field).toBeInvalid();
  });

  it('mints a fresh key each time it opens', async () => {
    const user = userEvent.setup();
    updateProfile.mockResolvedValue({ ok: true });
    renderButton();

    for (const name of ['Esi A', 'Esi B']) {
      const dialog = await openDialog(user);
      const field = within(dialog).getByRole('textbox', { name: /Display name/ });
      await user.clear(field);
      await user.type(field, name);
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    }

    expect(updateProfile).toHaveBeenCalledTimes(2);
    expect(submitted(1).idempotencyKey).not.toBe(submitted(0).idempotencyKey);
  });
});
