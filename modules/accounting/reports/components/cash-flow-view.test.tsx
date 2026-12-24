import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { cashFlowSchema } from '../classified-contract';
import { cashFlowFiguresWire, cashFlowWire } from '@/test/classified-statement-fixtures';
import { CashFlowView } from './cash-flow-view';

const show = (overrides: Record<string, unknown> = {}) =>
  renderWithProviders(<CashFlowView statement={cashFlowSchema.parse(cashFlowWire(overrides))} />);

const cells = (table: string, row: string | RegExp) =>
  within(within(screen.getByRole('table', { name: table })).getByRole('row', { name: row }))
    .getAllByRole('cell')
    .map((cell) => cell.textContent.replaceAll('\u00a0', ' '));

describe('CashFlowView', () => {
  it('starts operating activities from the surplus and ends each section with its total', () => {
    show();
    expect(cells('Operating activities', /^Net surplus/)).toEqual(['KES 500.00']);
    expect(cells('Operating activities', /^Unrealised exchange differences/)).toEqual([
      '-KES 20.00',
    ]);
    expect(cells('Operating activities', /^Change in member loans/)).toEqual(['-KES 300.00']);
    expect(cells('Operating activities', /^Net cash from operating/)).toEqual(['KES 180.00']);
    expect(cells('Investing activities', /^Net cash from investing/)).toEqual(['-KES 50.00']);
    expect(screen.getByText('There are no lines for financing activities.')).toBeInTheDocument();
  });

  it('carries the change in cash from the start to the end', () => {
    show();
    expect(cells('Change in cash', /^Net change in cash/)).toEqual(['KES 150.00']);
    expect(cells('Change in cash', /^Cash at the start/)).toEqual(['KES 1,000.00']);
    expect(cells('Change in cash', /^Cash at the end/)).toEqual(['KES 1,150.00']);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('sets a year earlier beside it by line code and explains each year', () => {
    show({
      covers_from: '01-04-2027',
      books_opened_on: '31-03-2027',
      comparative: cashFlowFiguresWire({
        from_date: '01-01-2026',
        to_date: '07-09-2026',
        covers_from: null,
        books_opened_on: '31-03-2027',
        closing_cash: '0',
      }),
    });
    const table = screen.getByRole('table', { name: 'Change in cash' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((heading) => heading.textContent),
    ).toEqual(['Line', '1 Jan 2027 to 7 Sep 2027', '1 Jan 2026 to 7 Sep 2026']);
    expect(cells('Change in cash', /^Cash at the end/)).toEqual(['KES 1,150.00', 'KES 0.00']);
    expect(cells('Operating activities', /^Change in member loans/)).toEqual([
      '-KES 300.00',
      '-KES 300.00',
    ]);
    expect(screen.getAllByRole('note').map((note) => note.textContent)).toEqual([
      'Your books opened on 31 Mar 2027, so the movements for 1 Jan 2027 to 7 Sep 2027 start on 1 Apr 2027.',
      'Your books opened on 31 Mar 2027, so there are no movements for 1 Jan 2026 to 7 Sep 2026.',
    ]);
    expect(
      screen.getByText('Both years use the lines your accounts have today.'),
    ).toBeInTheDocument();
  });

  it('says which earnings came in with the opening balances', () => {
    show({ net_income: '600.000000', opened_earnings: '100.000000' });
    expect(
      screen.getByText(
        "The surplus leaves out KES 100.00 of earnings that came in with the opening balances. The income statement's net income of KES 600.00 includes them.",
      ),
    ).toBeInTheDocument();
  });
});
