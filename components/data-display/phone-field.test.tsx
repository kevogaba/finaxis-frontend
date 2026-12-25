import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { PhoneField } from './phone-field';

function Harness({
  initial = '',
  country = 'KE',
  seen,
}: {
  initial?: string;
  country?: string;
  seen?: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <PhoneField
        label="Phone"
        country={country}
        value={value}
        onChange={(next) => {
          setValue(next);
          seen?.(next);
        }}
        helperText="Optional."
      />
      <output>{value}</output>
      <button
        type="button"
        onClick={() => {
          setValue('');
        }}
      >
        Clear
      </button>
    </>
  );
}
const phone = () => screen.getByRole('textbox', { name: 'Phone' });
const code = () => screen.getByRole('combobox', { name: 'Country code' });
const held = () => screen.getByRole('status').textContent;

describe('PhoneField', () => {
  it("starts on the institution's country and holds a local number as E.164", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    expect(code()).toHaveValue('KE +254');
    expect(phone()).toHaveAttribute('type', 'tel');
    expect(phone()).toHaveAccessibleDescription('Optional.');
    await user.type(phone(), '0712 000 140');
    // Nothing moves under the person's typing; leaving the field writes the number out.
    expect(phone()).toHaveValue('0712 000 140');
    expect(held()).toBe('+254712000140');
    await user.tab();
    expect(phone()).toHaveValue('712 000140');
    expect(held()).toBe('+254712000140');
  });

  it('shows a stored number under its own country, and changes nothing by being visited', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    renderWithProviders(<Harness initial="+256772123456" seen={seen} />);
    expect(code()).toHaveValue('UG +256');
    expect(phone()).toHaveValue('772 123456');
    await user.click(phone());
    await user.tab();
    expect(seen).not.toHaveBeenCalled();
  });

  it('takes the country from a number typed with its + code', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(phone(), '+256 772 123 456');
    expect(code()).toHaveValue('UG +256');
    expect(held()).toBe('+256772123456');
    await user.tab();
    expect(phone()).toHaveValue('772 123456');
  });

  it('finds a country by its name or its code, and reads the number there', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(phone(), '0772 123 456');
    await user.clear(code());
    await user.type(code(), 'ugan');
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Uganda/ }));
    expect(held()).toBe('+256772123456');
    expect(code()).toHaveValue('UG +256');
    await user.clear(code());
    await user.type(code(), '255');
    expect(within(screen.getByRole('listbox')).getByRole('option')).toHaveTextContent(
      'Tanzania (+255)',
    );
  });

  it('holds an unfinished number as something no check takes for a whole one', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(phone(), '0712');
    expect(held()).toBe('+254 0712');
    await user.tab();
    expect(phone()).toHaveValue('0712');
    await user.clear(phone());
    expect(held()).toBe('');
  });

  it('leaves a number no line can have as it was typed', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(phone(), '0712 00014');
    await user.tab();
    expect(phone()).toHaveValue('0712 00014');
    expect(code()).toHaveValue('KE +254');
  });

  it('has no country to assume when none is given', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness country="" />);
    expect(code()).toHaveValue('');
    await user.type(phone(), '0712000140');
    expect(held()).toBe('0712000140');
  });

  it('follows a value its form changes, such as a cleared search', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness initial="+256772123456" />);
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(phone()).toHaveValue('');
    expect(code()).toHaveValue('KE +254');
  });

  it('shows an unfinished number again as it was typed', () => {
    renderWithProviders(<Harness initial="+256 0772" />);
    expect(phone()).toHaveValue('+256 0772');
  });

  it.each([
    ['ug', 'Uganda (+256)'],
    ['tz', 'Tanzania (+255)'],
  ])('offers first the country whose name or letters start with %s', async (typed, first) => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.clear(code());
    await user.type(code(), typed);
    expect(screen.getAllByRole('option')[0]).toHaveTextContent(first);
  });
});
