import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { ChangeSection } from './change-section';

describe('ChangeSection', () => {
  it('shows what was there and what comes, and says how much stays', () => {
    renderWithProviders(
      <ChangeSection
        view={{
          id: 'identifiers',
          title: 'Identity and contacts',
          kept: 2,
          rows: [
            { label: 'Phone', before: ['****0101'], after: ['****0199'] },
            { label: 'Passport', before: ['****2345', 'Expires 30 Jun 2031'], after: null },
          ],
        }}
        now="Is now"
      />,
    );
    const table = screen.getByRole('table', { name: 'Identity and contacts' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['What', 'Is now', 'Becomes']);
    const [, phone, passport] = within(table).getAllByRole('row');
    expect(phone).toHaveTextContent('Phone****0101****0199');
    expect(passport).toHaveTextContent('Passport****2345Expires 30 Jun 2031Removed');
    expect(screen.getByText('2 others stay as they are.')).toBeInTheDocument();
  });
});
