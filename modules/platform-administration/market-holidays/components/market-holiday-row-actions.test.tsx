import { describe, expect, it } from 'vitest';
import { fireEvent, renderWithProviders, screen, within } from '@/test/test-utils';
import { MarketHolidayRowActions } from './market-holiday-row-actions';

const HOLIDAY_ID = '1a800000-0000-4000-8000-000000000101';

function openRename() {
  renderWithProviders(
    <MarketHolidayRowActions
      holidayId={HOLIDAY_ID}
      name="Labour Day"
      marketLabel="KE · Kenya"
      dateLabel="1 May 2027"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Rename Labour Day' }));
  const dialog = screen.getByRole('dialog');
  return { dialog, input: within(dialog).getByLabelText(/Holiday name/) };
}

describe('MarketHolidayRowActions', () => {
  it('names the holiday, its market and its date in the rename dialog', () => {
    const { dialog } = openRename();

    expect(within(dialog).getByText(/Labour Day, KE · Kenya, 1 May 2027/)).toBeInTheDocument();
  });

  it('disables Save on a blank name and says why', () => {
    const { dialog, input } = openRename();

    fireEvent.change(input, { target: { value: '   ' } });

    expect(within(dialog).getByRole('button', { name: 'Save name' })).toBeDisabled();
    expect(within(dialog).getByText('Give the holiday a name.')).toBeInTheDocument();
  });

  it('disables Save on a name over 200 characters', () => {
    const { dialog, input } = openRename();

    fireEvent.change(input, { target: { value: 'x'.repeat(201) } });

    expect(within(dialog).getByRole('button', { name: 'Save name' })).toBeDisabled();
  });

  it('enables Save on a name the platform accepts', () => {
    const { dialog, input } = openRename();

    fireEvent.change(input, { target: { value: 'Labour Day (renamed)' } });

    expect(within(dialog).getByRole('button', { name: 'Save name' })).toBeEnabled();
  });

  it('describes a cancel as the holiday no longer being a public holiday', () => {
    renderWithProviders(
      <MarketHolidayRowActions
        holidayId={HOLIDAY_ID}
        name="Labour Day"
        marketLabel="KE · Kenya"
        dateLabel="1 May 2027"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel holiday Labour Day' }));

    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/no longer a public holiday/)).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/working day/);
  });
});
