import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { dataKeyPageSchema, type DataKeyVersion } from '../data-key-contract';
import { DataKeyTable } from './data-key-table';

const versions: DataKeyVersion[] = [
  {
    version: 2,
    status: 'ACTIVE',
    algorithm: 'AES-256-GCM',
    kekReference: 'config:local1',
    activatedAt: '2026-12-22T09:00:00.000Z',
    retiredAt: null,
    destroyedAt: null,
    ciphertextCount: 0,
  },
  {
    version: 1,
    status: 'DECRYPT_ONLY',
    algorithm: 'AES-256-GCM',
    kekReference: 'config:local1',
    activatedAt: '2026-07-01T08:00:00.000Z',
    retiredAt: '2026-12-22T09:00:00.000Z',
    destroyedAt: null,
    ciphertextCount: 1204,
  },
];

describe('DataKeyTable', () => {
  it('lists each version with its status, key-encryption key and UTC times, as a focusable region', () => {
    renderWithProviders(<DataKeyTable versions={versions} />);

    const region = screen.getByRole('region', { name: 'Data key versions table' });
    expect(region).toHaveAttribute('tabindex', '0');
    const table = within(region).getByRole('table', { name: 'Data key versions' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3); // header + 2
    const rowOf = (text: string) => {
      const row = rows.find((candidate) => within(candidate).queryByText(text) !== null);
      if (row === undefined) throw new Error(`no row shows ${text}`);
      return within(row);
    };
    expect(rowOf('Version 2').getByText('Active')).toBeInTheDocument();
    expect(rowOf('Version 1').getByText('Decrypt only')).toBeInTheDocument();
    expect(rowOf('Version 1').getByText('1,204')).toBeInTheDocument();
    expect(within(table).getAllByText('config:local1')).toHaveLength(2);
    expect(within(table).getAllByText(/UTC/).length).toBeGreaterThan(0);
  });

  it('shows no key material: no wrapped key or plaintext field appears', () => {
    renderWithProviders(<DataKeyTable versions={versions} />);
    expect(screen.queryByText(/wrapped/i)).toBeNull();
    expect(screen.queryByText(/plaintext/i)).toBeNull();
  });
});

describe('DataKeyTable wrapped key material', () => {
  it('renders no wrapped_key the wire carried', () => {
    const page = dataKeyPageSchema.parse({
      items: [
        {
          version: 1,
          status: 'ACTIVE',
          algorithm: 'AES-256-GCM',
          kek_reference: 'config:local1',
          activated_at: '2026-07-01T08:00:00.000Z',
          retired_at: null,
          destroyed_at: null,
          ciphertext_count: 0,
          wrapped_key: 'WRAPPED-SECRET-BYTES',
        },
      ],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    const { container } = renderWithProviders(<DataKeyTable versions={page.items} />);
    expect(container.textContent).not.toContain('WRAPPED-SECRET-BYTES');
    expect(screen.getByRole('table', { name: 'Data key versions' })).toBeInTheDocument();
  });
});
