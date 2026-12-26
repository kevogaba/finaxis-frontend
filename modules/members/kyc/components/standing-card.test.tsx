import { expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { StandingCard } from './standing-card';

const standing = {
  status: 'ACTIVE',
  kycCurrent: true,
  kycDueOn: '31-08-2028',
  restrictions: [],
  mandate: null,
};

it('says nothing limits a member in good standing, and when their next review is due', () => {
  renderWithProviders(<StandingCard standing={{ ok: true, value: standing }} />);
  expect(screen.getByText('Nothing')).toBeInTheDocument();
  expect(screen.getByText('Up to date')).toBeInTheDocument();
  expect(screen.getByText('31 Aug 2028')).toBeInTheDocument();
  expect(screen.queryByText('Signatories')).toBeNull();
});

it('says each thing that limits a member, and who can sign for an entity', () => {
  renderWithProviders(
    <StandingCard
      standing={{
        ok: true,
        value: {
          ...standing,
          kycCurrent: false,
          kycDueOn: null,
          restrictions: ['KYC_EXPIRED', 'SIGNATORIES_INSUFFICIENT'],
          mandate: { rule: 'ANY_TWO', required: 2, counted: 1, satisfied: false },
        },
      }}
    />,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText('Out of date')).toBeInTheDocument();
  expect(screen.getByText('None scheduled')).toBeInTheDocument();
  expect(screen.getByText('1 can sign, 2 needed')).toBeInTheDocument();
});

it('says why it can’t be read, with the reference to report', () => {
  renderWithProviders(
    <StandingCard
      standing={{
        ok: false,
        problem: {
          title: 'Too many requests',
          message: 'Please wait a moment and try again.',
          code: 'rate_limited',
          requestId: 'req-standing-1',
        },
      }}
    />,
  );
  const card = screen.getByRole('region', { name: 'Standing' });
  expect(within(card).getByRole('alert')).toHaveTextContent('Too many requests');
  expect(within(card).getByText('Reference: req-standing-1')).toBeInTheDocument();
});
