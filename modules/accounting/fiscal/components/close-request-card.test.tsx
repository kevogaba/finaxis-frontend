import { describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { CloseRequest } from '../fiscal-contract';
import { CloseRequestCard } from './close-request-card';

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
function renderCard(
  request: CloseRequest,
  callerId: string | null,
  names: ReadonlyMap<string, string> = new Map(),
) {
  renderWithProviders(
    <CloseRequestCard
      request={request}
      callerId={callerId}
      timeZone="Africa/Nairobi"
      names={names}
    />,
  );
}

describe('CloseRequestCard', () => {
  it('names the caller as You, ignoring letter case', () => {
    renderCard({ ...REQUEST, requestedBy: CALLER.toUpperCase() }, CALLER);

    expect(screen.getByText('You')).toBeInTheDocument();
  });

  it('names another member, or shows a short id for one outside the organisation', () => {
    renderCard(REQUEST, CALLER, new Map([[OTHER, 'Brian Mwangi']]));
    expect(screen.getByText('Brian Mwangi')).toBeInTheDocument();
    cleanup();

    renderCard(REQUEST, CALLER);

    expect(screen.getByText(`Another member (${OTHER.slice(0, 8)})`)).toBeInTheDocument();
  });

  it('holds no buttons: the decisions are in the header', () => {
    renderCard(REQUEST, CALLER);

    expect(screen.queryByRole('button')).toBeNull();
  });
});
