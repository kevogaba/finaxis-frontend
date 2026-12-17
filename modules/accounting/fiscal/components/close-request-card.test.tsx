import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { CloseRequest } from '../fiscal-contract';
import { CloseRequestCard, type RequestDecisionView } from './close-request-card';

vi.mock('../fiscal-actions', () => ({
  closeRequestDecisionAction: vi.fn(),
}));

const CALLER = '5a5a5a5a-0000-4000-8000-000000000001';
const OTHER = '9f9f9f9f-0000-4000-8000-000000000002';
const REQUEST: CloseRequest = {
  id: '33333333-3333-4333-8333-333333333333',
  fiscalPeriodId: '22222222-2222-4222-8222-222222222222',
  status: 'PENDING',
  closeBeforePeriodEnd: false,
  requestReason: 'Month end close',
  requestedBy: OTHER,
  requestedAt: '2026-09-07T10:28:00+03:00',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  rowVersion: 1,
};
const DECISIONS: RequestDecisionView[] = [
  { decision: 'approve', allowed: true },
  { decision: 'reject', allowed: true },
  {
    decision: 'withdraw',
    allowed: false,
    reason: 'Only the person who asked for this close can withdraw it.',
  },
];

function renderCard(request: CloseRequest, callerId: string | null, decisions = DECISIONS) {
  renderWithProviders(
    <CloseRequestCard
      periodName="March 2026"
      request={request}
      callerId={callerId}
      timeZone="Africa/Nairobi"
      decisions={decisions}
      contextOrganisationId="org-1"
    />,
  );
}

describe('CloseRequestCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('names the caller as You, ignoring letter case', () => {
    renderCard({ ...REQUEST, requestedBy: CALLER.toUpperCase() }, CALLER);

    expect(screen.getByText('You')).toBeInTheDocument();
  });

  it('names another member by short id', () => {
    renderCard(REQUEST, CALLER);

    expect(screen.getByText(`Another member (${OTHER.slice(0, 8)})`)).toBeInTheDocument();
  });

  it('blocks Approve for the requester with the sentence that says so', () => {
    renderCard(REQUEST, OTHER, [
      {
        decision: 'approve',
        allowed: false,
        reason: 'You asked for this close. A different person must decide it.',
      },
    ]);

    const approve = screen.getByRole('button', { name: 'Approve and close' });
    expect(approve).toBeDisabled();
    expect(approve).toHaveAccessibleDescription(
      'You asked for this close. A different person must decide it.',
    );
  });
});
