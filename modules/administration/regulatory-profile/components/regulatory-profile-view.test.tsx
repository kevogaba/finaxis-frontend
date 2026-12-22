import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { RegulatoryProfile } from '../profile-contract';
import { RegulatoryProfileView } from './regulatory-profile-view';

const PROFILE: RegulatoryProfile = {
  organisationId: '14e10000-0000-4000-8000-0000000000bb',
  businessDate: '22-12-2026',
  marketCode: 'KE',
  pack: {
    code: 'KE-SASRA-NWDT',
    name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
    regulator: 'SASRA',
    licenceClass: 'NWDT',
  },
  version: {
    id: '0195f2a0-5555-7000-8000-000000000009',
    versionNumber: 1,
    effectiveFrom: '01-01-2026',
    effectiveTo: null,
  },
  supportedLanguages: ['en', 'sw'],
  defaultLanguage: 'en',
  parameters: [
    {
      key: 'min_core_capital_amount',
      valueType: 'MONEY',
      value: { amount: '5000000', currency: 'KES' },
      sourceCitation: 'LN 82 of 2020, reg 11(1)(a)',
    },
  ],
};

describe('RegulatoryProfileView', () => {
  it('lists the pack facts as a description list, one term and definition each', () => {
    renderWithProviders(<RegulatoryProfileView profile={PROFILE} />);

    const card = screen.getByRole('region', { name: 'Regulatory pack' });
    const terms = within(card).getAllByRole('term');
    const definitions = within(card).getAllByRole('definition');
    expect(terms).toHaveLength(9);
    expect(definitions).toHaveLength(9);
    expect(terms[0]).toHaveTextContent('Pack');
    expect(definitions[0]).toHaveTextContent(PROFILE.pack.name);
  });

  it('shows the MONEY parameter as its currency and figure, in a focusable table region', () => {
    renderWithProviders(<RegulatoryProfileView profile={PROFILE} />);

    const region = screen.getByRole('region', { name: 'Parameters table' });
    expect(region).toHaveAttribute('tabindex', '0');
    const table = within(region).getByRole('table', { name: 'Parameters' });
    expect(table).toHaveTextContent('KES 5,000,000.00');
  });

  it('pads the languages list like its sibling cards', () => {
    renderWithProviders(<RegulatoryProfileView profile={PROFILE} />);

    const list = screen.getByRole('list');
    expect(list).toHaveTextContent('English (default)');
    expect(list).toHaveTextContent('Swahili');
  });
});
