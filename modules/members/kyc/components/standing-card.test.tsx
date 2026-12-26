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
  renderWithProviders(
    <StandingCard
      standing={{ ok: true, value: standing }}
      guarantor={{ ok: true, value: { eligible: true, reasons: [] } }}
    />,
  );
  expect(screen.getByText('Nothing')).toBeInTheDocument();
  expect(screen.getByText('Up to date')).toBeInTheDocument();
  expect(screen.getByText('31 Aug 2028')).toBeInTheDocument();
  expect(screen.queryByText('Signatories')).toBeNull();
  expect(screen.getByText('Can guarantee a loan')).toBeInTheDocument();
  expect(screen.getByText('Yes')).toBeInTheDocument();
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
      guarantor={{ ok: true, value: { eligible: false, reasons: ['NOT_INDIVIDUAL'] } }}
    />,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText('Out of date')).toBeInTheDocument();
  expect(screen.getByText('None scheduled')).toBeInTheDocument();
  expect(screen.getByText('1 can sign, 2 needed')).toBeInTheDocument();
  expect(screen.getByText('No. Only a person can guarantee a loan.')).toBeInTheDocument();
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
      guarantor={{ ok: true, value: { eligible: true, reasons: [] } }}
    />,
  );
  const card = screen.getByRole('region', { name: 'Standing' });
  expect(within(card).getByRole('alert')).toHaveTextContent('Too many requests');
  expect(within(card).getByText('Reference: req-standing-1')).toBeInTheDocument();
});

it('keeps the rest of the card when whether they can guarantee can’t be read', () => {
  renderWithProviders(
    <StandingCard
      standing={{ ok: true, value: standing }}
      guarantor={{
        ok: false,
        problem: {
          title: 'Too many requests',
          message: 'Please wait a moment and try again.',
          code: 'rate_limited',
          requestId: 'req-guarantor-1',
        },
      }}
    />,
  );
  expect(screen.getByText('Up to date')).toBeInTheDocument();
  expect(screen.queryByText('Can guarantee a loan')).toBeNull();
  expect(screen.getByText('Reference: req-guarantor-1')).toBeInTheDocument();
});
