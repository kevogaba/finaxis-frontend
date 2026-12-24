import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { changesInEquitySchema } from '../classified-contract';
import { equityFiguresWire, equityWire } from '@/test/classified-statement-fixtures';
import { ChangesInEquityView } from './changes-in-equity-view';

const show = (overrides: Record<string, unknown> = {}) =>
  renderWithProviders(
    <ChangesInEquityView statement={changesInEquitySchema.parse(equityWire(overrides))} />,
  );

describe('ChangesInEquityView', () => {
  it('has a column per component, the unclosed earnings and the total, and a row per movement', () => {
    show();
    const table = screen.getByRole('table', { name: 'Changes in equity' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((heading) => heading.textContent),
    ).toEqual(['Movement', 'Member share capital', 'Earnings not yet closed', 'Total']);
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((heading) => heading.textContent),
    ).toEqual([
      'Opening balance',
      'Surplus for the period',
      'Year-end close',
      'Appropriation of surplus',
      'Other movements',
      'Closing balance',
    ]);
    const closing = within(table).getByRole('row', { name: /^Closing balance/ });
    expect(
      within(closing)
        .getAllByRole('cell')
        .map((cell) => cell.textContent.replaceAll('\u00a0', ' ')),
    ).toEqual(['KES 700.00', 'KES 500.00', 'KES 1,200.00']);
  });

  it('shows a year earlier as a second table named by its dates', () => {
    show({
      comparative: equityFiguresWire({ from_date: '01-01-2026', to_date: '07-09-2026' }),
    });
    expect(screen.getByRole('table', { name: '1 Jan 2027 to 7 Sep 2027' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: '1 Jan 2026 to 7 Sep 2026' })).toBeInTheDocument();
    expect(
      screen.getByText('Both years use the lines your accounts have today.'),
    ).toBeInTheDocument();
  });
});
