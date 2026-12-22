import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { RotateDataKeyAction } from './rotate-data-key-action';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('RotateDataKeyAction', () => {
  it('disables the button and says why when rotation is blocked', () => {
    renderWithProviders(
      <RotateDataKeyAction
        tenantId={TENANT}
        tenantName="Pwani Fishermen SACCO"
        activeVersion={1}
        enabled={false}
        reason="The institution's status holds no live data, so its key cannot rotate."
      />,
    );
    const button = screen.getByRole('button', { name: 'Rotate key' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      "The institution's status holds no live data, so its key cannot rotate.",
    );
  });

  it('names the institution and both versions in its dialog before anything is sent', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <RotateDataKeyAction
        tenantId={TENANT}
        tenantName="Pwani Fishermen SACCO"
        activeVersion={2}
        enabled
        reason={null}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Rotate key' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Rotate the key for Pwani Fishermen SACCO?');
    expect(dialog).toHaveTextContent('makes version 3 the active key');
    expect(dialog).toHaveTextContent('retires version 2 to decrypt only');
    expect(dialog.querySelector('input[name="tenantId"]')).toHaveValue(TENANT);
  });
});
