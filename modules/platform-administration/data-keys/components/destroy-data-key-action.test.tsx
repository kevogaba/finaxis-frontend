import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { DataKeyVersion } from '../data-key-contract';
import { DataKeyTable } from './data-key-table';

const { destroyMock } = vi.hoisted(() => ({ destroyMock: vi.fn() }));
vi.mock('../data-key-actions', () => ({
  destroyDataKeyVersion: (...args: unknown[]) => destroyMock(...args) as unknown,
}));

const TENANT = '11111111-1111-4111-8111-111111111111';
const destroyFor = { tenantId: TENANT, tenantName: 'Pwani Fishermen SACCO' };
const key = (version: number, overrides: Partial<DataKeyVersion>): DataKeyVersion => ({
  version,
  status: 'DECRYPT_ONLY',
  algorithm: 'AES-256-GCM',
  kekReference: 'config:local1',
  activatedAt: '2026-07-01T08:00:00.000Z',
  retiredAt: '2026-08-01T08:00:00.000Z',
  destroyedAt: null,
  ciphertextCount: 0,
  ...overrides,
});
const versions = [
  key(4, { status: 'ACTIVE', retiredAt: null }),
  key(3, { ciphertextCount: 12 }),
  key(2, {}),
  key(1, { status: 'DESTROYED', destroyedAt: '2026-09-01T08:00:00.000Z' }),
];

beforeEach(() => {
  destroyMock.mockReset();
});

describe('destroying a data key version', () => {
  it('offers it only on a retired version with nothing encrypted under it', () => {
    renderWithProviders(<DataKeyTable versions={versions} destroyFor={destroyFor} />);
    expect(
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Destroy version 2']);
  });

  it('offers nothing, and no Actions column, without the rotate code', () => {
    renderWithProviders(<DataKeyTable versions={versions} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).toBeNull();
  });

  it('says it is permanent, sends what was typed, and moves focus to the table afterwards', async () => {
    const user = userEvent.setup();
    destroyMock.mockResolvedValue({ ok: true });
    const { rerender } = renderWithProviders(
      <DataKeyTable versions={versions} destroyFor={destroyFor} />,
    );
    await user.click(screen.getByRole('button', { name: 'Destroy version 2' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Destroy version 2 for Pwani Fishermen SACCO?');
    expect(dialog).toHaveTextContent("This can't be undone.");
    await user.type(within(dialog).getByRole('textbox', { name: /Type 2 to confirm/ }), '2');
    await user.type(within(dialog).getByRole('textbox', { name: /Reason for destroying/ }), 'Done');
    await user.click(within(dialog).getByRole('button', { name: 'Destroy version' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    const sent = destroyMock.mock.calls[0]?.[1] as FormData;
    expect(Object.fromEntries(sent)).toMatchObject({
      tenantId: TENANT,
      version: '2',
      confirmation: '2',
      reason: 'Done',
    });

    rerender(
      <DataKeyTable
        versions={versions.map((item) =>
          item.version === 2 ? { ...item, status: 'DESTROYED' as const } : item,
        )}
        destroyFor={destroyFor}
      />,
    );
    expect(screen.getByRole('region', { name: 'Data key versions table' })).toHaveFocus();
  });
});
