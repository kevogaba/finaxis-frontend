import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { CloseRequest } from '../fiscal-contract';
import { CloseRequestHistory } from './close-request-history';

const { router } = vi.hoisted(() => {
  const push = vi.fn();
  return { router: { push, replace: vi.fn(), refresh: vi.fn() } };
});
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/accounting/fiscal',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));

const CALLER = '5a5a5a5a-0000-4000-8000-000000000001';
const DECIDED: CloseRequest = {
  id: '33333333-3333-4333-8333-333333333333',
  fiscalPeriodId: '22222222-2222-4222-8222-222222222222',
  status: 'APPROVED',
  closeBeforePeriodEnd: false,
  requestReason: 'Month end close',
  requestedBy: CALLER,
  requestedAt: '2026-09-07T10:28:00+03:00',
  decidedBy: '9f9f9f9f-0000-4000-8000-000000000002',
  decidedAt: '2026-09-07T11:00:00+03:00',
  decisionReason: 'Looks right',
  rowVersion: 2,
};
const UNDECIDED: CloseRequest = {
  ...DECIDED,
  id: '44444444-4444-4444-8444-444444444444',
  requestReason: 'Early close request',
  status: 'PENDING',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
};
const PAGE = {
  number: 0,
  size: 10,
  totalItems: 2,
  totalPages: 1,
  hasNext: false,
  hasPrevious: false,
};

describe('CloseRequestHistory', () => {
  it('renders a decided row and dashes for an undecided one', () => {
    renderWithProviders(
      <CloseRequestHistory
        requests={[DECIDED, UNDECIDED]}
        page={PAGE}
        callerId={CALLER}
        timeZone="Africa/Nairobi"
        names={new Map()}
      />,
    );

    const table = screen.getByRole('table', { name: 'Close requests' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    const decided = screen.getByRole('row', { name: /Looks right/ });
    expect(within(decided).getByText('Approved')).toBeInTheDocument();
    expect(within(decided).getByText('You')).toBeInTheDocument();
    const undecided = screen.getByRole('row', { name: /Early close request/ });
    expect(within(undecided).getAllByText('—')).toHaveLength(3);
  });

  it('says so when there are no requests', () => {
    renderWithProviders(
      <CloseRequestHistory
        requests={[]}
        page={{ ...PAGE, totalItems: 0, totalPages: 0 }}
        callerId={CALLER}
        timeZone="Africa/Nairobi"
        names={new Map()}
      />,
    );

    expect(screen.getByText('No close requests yet.')).toBeInTheDocument();
  });
});
