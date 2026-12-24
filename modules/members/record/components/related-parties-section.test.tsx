import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import type { RelatedParty } from '../member-record-contract';
import { RelatedPartiesSections } from './related-parties-section';

const party = (overrides: Partial<RelatedParty>): RelatedParty => ({
  id: '1e300000-0000-4000-8000-000000000001',
  kind: 'NEXT_OF_KIN',
  fullName: 'Otieno Sample',
  relationship: 'Spouse',
  contact: '*********0102',
  allocationPercent: null,
  dateOfBirth: null,
  guardianName: null,
  guardianContact: null,
  identificationType: null,
  identificationNumber: null,
  ...overrides,
});

const adult = party({
  id: '1e300000-0000-4000-8000-000000000002',
  kind: 'NOMINEE',
  allocationPercent: '60.00',
  identificationType: 'NATIONAL_ID',
  identificationNumber: '****5678',
});
const minor = party({
  id: '1e300000-0000-4000-8000-000000000003',
  kind: 'NOMINEE',
  fullName: 'Adhiambo Sample',
  relationship: 'Daughter',
  contact: null,
  allocationPercent: '40.00',
  dateOfBirth: '09-09-2015',
  guardianName: 'Otieno Sample',
  guardianContact: '*********0102',
});

const section = (name: string) => screen.getByRole('region', { name });

describe('RelatedPartiesSections', () => {
  it('shows each nominee with their share, and what the shares come to', () => {
    renderWithProviders(<RelatedPartiesSections parties={[party({}), adult, minor]} />);
    const nominees = section('Nominees');
    expect(within(nominees).getByText('Shares come to 100.00%.')).toBeInTheDocument();
    const [, first, second] = within(nominees).getAllByRole('row');
    expect(first).toHaveTextContent('60.00%');
    expect(first).toHaveTextContent('National ID ****5678');
    expect(second).toHaveTextContent('9 Sep 2015');
    expect(second).toHaveTextContent('Otieno Sample, *********0102');
  });

  it('keeps next of kin and beneficiaries to who they are and how to reach them', () => {
    renderWithProviders(<RelatedPartiesSections parties={[party({}), adult]} />);
    const kin = section('Next of kin');
    expect(within(kin).getAllByRole('row')[1]).toHaveTextContent(
      'Otieno SampleSpouse*********0102',
    );
    expect(within(kin).queryByText(/%/)).not.toBeInTheDocument();
  });

  it('shows a kind this app does not know yet, in words, after the three it knows', () => {
    renderWithProviders(
      <RelatedPartiesSections parties={[party({ kind: 'TRUSTEE_CONTACT' }), adult]} />,
    );
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Next of kin',
      'Nominees',
      'Beneficiaries',
      'Trustee contact',
    ]);
    expect(within(section('Trustee contact')).getByText('Otieno Sample')).toBeInTheDocument();
  });

  it('gives an author a way in, on each card and each person', () => {
    renderWithProviders(
      <RelatedPartiesSections
        parties={[party({}), adult]}
        cardAction={(kind) => <button type="button">Add {kind}</button>}
        rowActions={({ id }) => <button type="button">Edit {id}</button>}
      />,
    );
    expect(
      within(section('Beneficiaries')).getByRole('button', { name: 'Add BENEFICIARY' }),
    ).toBeInTheDocument();
    expect(
      within(section('Nominees')).getByRole('button', { name: `Edit ${adult.id}` }),
    ).toBeInTheDocument();
  });

  it('says so for each kind that has nobody, and adds up no shares', () => {
    renderWithProviders(<RelatedPartiesSections parties={[]} />);
    for (const name of ['Next of kin', 'Nominees', 'Beneficiaries']) {
      expect(within(section(name)).getByText('None recorded.')).toBeInTheDocument();
    }
    expect(screen.queryByText(/Shares come to/)).not.toBeInTheDocument();
  });
});
