import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { MemberAddress } from '../member-record-contract';
import { AddressCards } from './address-cards';

const address = (type: string, line1: string): MemberAddress => ({
  type,
  line1,
  line2: null,
  locality: 'Kisumu',
  region: null,
  postalCode: '40100',
  countryCode: 'KE',
});
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('AddressCards', () => {
  it('shows each address as it is written on an envelope', () => {
    renderWithProviders(<AddressCards addresses={[address('PHYSICAL', '12 Example Road')]} />);
    expect(card('Physical address').getByText('12 Example Road')).toBeInTheDocument();
    expect(card('Physical address').getByText('Kisumu, 40100')).toBeInTheDocument();
    expect(card('Physical address').getByText('Kenya')).toBeInTheDocument();
    expect(card('Postal address').getByText('None recorded.')).toBeInTheDocument();
  });

  it('gives its author a way into each address, and nobody else', () => {
    const addresses = [address('PHYSICAL', '12 Example Road'), address('WORK_SITE', 'Plot 4')];
    const { unmount } = renderWithProviders(
      <AddressCards addresses={addresses} editHref="/members/m/edit/addresses" />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Edit physical address' })).toHaveAttribute(
      'href',
      '/members/m/edit/addresses/physical',
    );
    expect(screen.getByRole('link', { name: 'Add postal address' })).toHaveAttribute(
      'href',
      '/members/m/edit/addresses/postal',
    );
    unmount();
    renderWithProviders(<AddressCards addresses={addresses} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('leaves out no address of a type this page does not know', () => {
    renderWithProviders(<AddressCards addresses={[address('WORK_SITE', 'Plot 4')]} />);
    expect(card('Work site address').getByText('Plot 4')).toBeInTheDocument();
  });
});
