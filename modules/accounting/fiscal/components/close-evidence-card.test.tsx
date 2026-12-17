import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { CloseEvidence } from '../fiscal-contract';
import { CloseEvidenceCard } from './close-evidence-card';

const EVIDENCE: CloseEvidence = {
  periodStart: '01-03-2026',
  periodEnd: '31-03-2026',
  businessDate: '07-04-2026',
  debitTotal: '98765432109876543.210000',
  creditTotal: '98765432109876543.210000',
  accountsMoved: 12,
  periodEndOverridden: true,
  accountsRevalued: 3,
};

describe('CloseEvidenceCard', () => {
  it('says the period was never closed for null', () => {
    renderWithProviders(<CloseEvidenceCard evidence={null} />);

    expect(screen.getByText('This period has never been closed.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders a totals string above 2^53 digit for digit', () => {
    renderWithProviders(<CloseEvidenceCard evidence={EVIDENCE} />);

    expect(screen.getAllByText('98765432109876543.210000')).toHaveLength(2);
    expect(screen.getByText('Closed before the period ended')).toBeInTheDocument();
    expect(screen.getByText('Yes')).toBeInTheDocument();
  });
});
