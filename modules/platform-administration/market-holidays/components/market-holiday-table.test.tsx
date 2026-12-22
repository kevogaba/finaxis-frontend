import { describe, expect, it } from 'vitest';
import { renderWithProviders, screen, within } from '@/test/test-utils';
import type { MarketHoliday } from '../market-holiday-contract';
import { MarketHolidayTable } from './market-holiday-table';

const ACTIVE: MarketHoliday = {
  id: '1a800000-0000-4000-8000-000000000101',
  marketCode: 'KE',
  holidayDate: '01-01-2027',
  name: "New Year's Day",
  sourceCitation: 'Gazette Notice 1 of 2026',
  status: 'ACTIVE',
};
const CANCELLED: MarketHoliday = {
  ...ACTIVE,
  id: '1a800000-0000-4000-8000-000000000102',
  holidayDate: '07-07-2027',
  name: 'Withdrawn fixture holiday',
  status: 'CANCELLED',
};

describe('MarketHolidayTable', () => {
  it('names the market by its label alone, in a focusable region', () => {
    renderWithProviders(<MarketHolidayTable holidays={[ACTIVE]} canManage />);

    expect(screen.getByRole('region', { name: 'Market holidays table' })).toHaveAttribute(
      'tabindex',
      '0',
    );
    expect(screen.getByText('KE · Kenya')).toBeInTheDocument();
    expect(screen.queryByText('KE · KE · Kenya')).not.toBeInTheDocument();
  });

  it('offers rename and cancel on an ACTIVE row, naming the holiday, and none on a cancelled one', () => {
    renderWithProviders(<MarketHolidayTable holidays={[ACTIVE, CANCELLED]} canManage />);

    expect(screen.getByRole('button', { name: "Rename New Year's Day" })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: "Cancel holiday New Year's Day" }),
    ).toBeInTheDocument();
    const cancelledRow = screen.getByRole('row', { name: /Withdrawn fixture holiday/ });
    expect(within(cancelledRow).queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers no action to a holder who may only view', () => {
    renderWithProviders(<MarketHolidayTable holidays={[ACTIVE]} canManage={false} />);

    expect(screen.queryByRole('button', { name: /Rename|Cancel holiday/ })).not.toBeInTheDocument();
  });
});
