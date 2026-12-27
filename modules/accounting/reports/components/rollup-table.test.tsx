import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { accountRollupSchema } from '../report-contract';
import { RollupTable } from './rollup-table';

const PARENT = '0196c8a2-7d2f-7b1e-8a55-0000000000f1';
const CHILD = '0196c8a2-7d2f-7b1e-8a55-0000000000c2';
const GRANDCHILD = '0196c8a2-7d2f-7b1e-8a55-0000000000d3';

const drillHref = (accountId: string) => `/accounting/reports/rollup?root_account_id=${accountId}`;
const ledgerHref = (accountId: string) => `/accounting/reports/ledger/${accountId}`;

function items() {
  return accountRollupSchema.parse({
    functional_currency_code: 'KES',
    from_date: '01-01-2026',
    to_date: '07-09-2026',
    items: [
      {
        account_id: PARENT,
        account_code: '1000',
        account_name: 'Assets',
        account_class: 'ASSET',
        parent_account_id: null,
        depth: 1,
        own_signed: '0',
        subtree_signed: '-134215.000000',
      },
      {
        account_id: CHILD,
        account_code: '1000-1.2',
        account_name: 'Savings',
        account_class: 'ASSET',
        parent_account_id: PARENT,
        depth: 2,
        own_signed: '0',
        subtree_signed: '-134215.000000',
      },
      {
        account_id: GRANDCHILD,
        account_code: '1000-1.2.1',
        account_name: 'Savings sub-account',
        account_class: 'ASSET',
        parent_account_id: CHILD,
        depth: 3,
        own_signed: '-134215.000000',
        subtree_signed: '-134215.000000',
      },
    ],
  }).items;
}

function rowOf(name: RegExp): HTMLElement {
  const row = screen.getByRole('rowheader', { name });
  return row;
}

describe('RollupTable', () => {
  it('the Roll up from here link is underlined, so its row text does not tell it apart by colour alone', () => {
    renderWithProviders(
      <RollupTable items={items()} currency="KES" drillHref={drillHref} ledgerHref={ledgerHref} />,
    );

    const drillLinks = screen.getAllByRole('link', { name: 'Roll up from here' });
    expect(drillLinks.length).toBeGreaterThan(0);
    for (const link of drillLinks) {
      expect(getComputedStyle(link).textDecorationLine).toBe('underline');
    }
  });

  it('the screen-reader caption is a 1 px box, so it cannot widen a page that does not scroll', () => {
    const { container } = renderWithProviders(
      <RollupTable items={items()} currency="KES" drillHref={drillHref} ledgerHref={ledgerHref} />,
    );

    expect(container.querySelector('caption')).toHaveStyle({ width: '1px', height: '1px' });
  });

  it('indents depth 3 more than depth 1', () => {
    renderWithProviders(
      <RollupTable items={items()} currency="KES" drillHref={drillHref} ledgerHref={ledgerHref} />,
    );

    const shallow = parseFloat(getComputedStyle(rowOf(/^1000 Assets/)).paddingLeft);
    const deep = parseFloat(getComputedStyle(rowOf(/1000-1\.2\.1/)).paddingLeft);
    // The indent is in theme spacing units, so the test compares the two rows, not pixels.
    expect(deep).toBeGreaterThan(shallow);
  });

  it('a parent links Roll up from here, a leaf links the ledger', () => {
    renderWithProviders(
      <RollupTable items={items()} currency="KES" drillHref={drillHref} ledgerHref={ledgerHref} />,
    );

    const drills = screen.getAllByRole('link', { name: 'Roll up from here' });
    expect(drills.map((link) => link.getAttribute('href'))).toEqual([
      drillHref(PARENT),
      drillHref(CHILD),
    ]);
    expect(screen.getByRole('link', { name: '1000-1.2.1' })).toHaveAttribute(
      'href',
      ledgerHref(GRANDCHILD),
    );
  });

  it('the root row of a roll-up has no Roll up from here link, the others keep theirs', () => {
    renderWithProviders(
      <RollupTable
        items={items()}
        currency="KES"
        rootAccountId={PARENT}
        drillHref={drillHref}
        ledgerHref={ledgerHref}
      />,
    );

    const drills = screen.getAllByRole('link', { name: 'Roll up from here' });
    expect(drills.map((link) => link.getAttribute('href'))).toEqual([drillHref(CHILD)]);
    expect(
      within(rowOf(/^1000 Assets/)).queryByRole('link', { name: 'Roll up from here' }),
    ).toBeNull();
  });

  it('shows a credit movement as KES 134,215.00 Cr', () => {
    const { container } = renderWithProviders(
      <RollupTable items={items()} currency="KES" drillHref={drillHref} ledgerHref={ledgerHref} />,
    );

    const row = within(container).getByRole('row', { name: /^1000 Assets/ });
    expect(within(row).getByText('KES 134,215.00 Cr')).toBeInTheDocument();
  });

  it('with a currency shows it beside each figure', () => {
    renderWithProviders(
      <RollupTable items={items()} currency="KES" drillHref={drillHref} ledgerHref={ledgerHref} />,
    );

    expect(screen.getAllByText('KES 134,215.00 Cr').length).toBeGreaterThan(0);
  });
});
