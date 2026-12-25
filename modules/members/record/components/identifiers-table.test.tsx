import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import type { MemberIdentifier } from '../member-record-contract';
import { IdentifiersTable } from './identifiers-table';

const identifier = (overrides: Partial<MemberIdentifier>): MemberIdentifier => ({
  id: '1e200000-0000-4000-8000-000000000001',
  type: 'NATIONAL_ID',
  value: '****4567',
  verificationStatus: 'VERIFIED',
  expiresOn: null,
  ...overrides,
});

describe('IdentifiersTable', () => {
  it('shows each value as the platform sent it, what its check found and when it expires', () => {
    renderWithProviders(
      <IdentifiersTable
        identifiers={[
          identifier({}),
          identifier({
            id: '1e200000-0000-4000-8000-000000000002',
            type: 'PASSPORT',
            value: '****2345',
            verificationStatus: 'UNVERIFIED',
            expiresOn: '30-06-2031',
          }),
          identifier({
            id: '1e200000-0000-4000-8000-000000000003',
            type: 'PHONE',
            value: '*********0101',
            verificationStatus: 'UNVERIFIED',
          }),
        ]}
      />,
    );
    const table = screen.getByRole('table', { name: 'Identity and contacts' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Type', 'Number or contact', 'Checked', 'Expires']);
    const [, national, passport, phone] = within(table).getAllByRole('row');
    expect(national).toHaveTextContent('National ID****4567Verified—');
    expect(passport).toHaveTextContent('Passport****2345Not checked30 Jun 2031');
    expect(phone).toHaveTextContent('Phone*********0101Not applicable—');
  });

  it('leads to the checks of each number a document proves, and offers one to who may check', () => {
    renderWithProviders(
      <IdentifiersTable
        checksUnder="/members/m-1/identity"
        check={{ memberId: 'm-1', rowVersion: 1 }}
        identifiers={[
          identifier({ id: 'i-1', verificationStatus: 'UNVERIFIED' }),
          identifier({ id: 'i-2', type: 'TAX_ID' }),
          identifier({ id: 'i-3', type: 'PHONE', verificationStatus: 'UNVERIFIED' }),
        ]}
      />,
    );
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/members/m-1/identity/i-1',
      '/members/m-1/identity/i-2',
    ]);
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Check']);
  });
});
