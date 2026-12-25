import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, waitFor } from '@/test/test-utils';

const { open, useOpenPlatform } = vi.hoisted(() => {
  const opener = vi.fn<(name: string) => Promise<boolean>>();
  return { open: opener, useOpenPlatform: vi.fn(() => opener) };
});
vi.mock('@/components/shell/use-open-platform', () => ({ useOpenPlatform }));

const { PlatformCard } = await import('./platform-card');

const show = () =>
  renderWithProviders(
    <PlatformCard
      platformOrganisationId="platform-1"
      platformName="Finaxis Platform"
      organisationName="Greenfield SACCO"
    />,
  );

beforeEach(() => {
  open.mockReset();
});

describe('PlatformCard', () => {
  it('stands apart, says it leaves the society, and opens the platform', async () => {
    open.mockResolvedValue(true);
    show();
    expect(screen.getByRole('region', { name: 'Outside this SACCO' })).toBeVisible();

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Platform administration Leaves Greenfield SACCO and opens the Finaxis platform',
      }),
    );
    expect(useOpenPlatform).toHaveBeenCalledWith('platform-1');
    expect(open).toHaveBeenCalledWith('Finaxis Platform');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so when it could not, and can be tried again', async () => {
    open.mockResolvedValue(false);
    show();
    await userEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Platform administration couldn't be opened. Try again.",
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Platform administration/ })).toBeEnabled();
    });
  });
});
