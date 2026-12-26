import { screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import { renderWithProviders } from '@/test/test-utils';

const { getLatestReview, getReviewReadiness, listMemberReviews } = vi.hoisted(() => ({
  getLatestReview: vi.fn(),
  getReviewReadiness: vi.fn(),
  listMemberReviews: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/members/x/kyc-reviews',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => Promise.resolve({ kind: 'none' }),
}));
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => Promise.resolve('Africa/Nairobi'),
}));
vi.mock('@/modules/members/changes/change-people', () => ({
  readPeople: () => Promise.resolve(() => 'Someone'),
}));
vi.mock('@/modules/members/record/member-record-service', () => ({
  getMember: () => Promise.resolve({ id: 'x' }),
}));
vi.mock('@/modules/members/kyc/kyc-service', () => ({
  getLatestReview: () => getLatestReview() as unknown,
  getReviewReadiness: () => getReviewReadiness() as unknown,
  listMemberReviews: () => listMemberReviews() as unknown,
}));

const { default: MemberKycReviewsTab } = await import('./page');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const done = {
  id: '2e000000-0000-4000-8000-000000000001',
  memberId: MEMBER,
  dueOn: '12-01-2026',
  status: 'COMPLETED',
  completedOn: '10-01-2026',
  outcome: 'CONFIRMED',
  submittedBy: null,
  submittedAt: null,
  decidedBy: null,
  decidedAt: null,
  returnReason: null,
  rowVersion: 2,
};

const show = async () =>
  renderWithProviders(
    <>
      {await MemberKycReviewsTab({
        params: Promise.resolve({ memberId: MEMBER }),
        searchParams: Promise.resolve({}),
      })}
    </>,
  );

beforeEach(() => {
  listMemberReviews.mockResolvedValue({
    items: [done],
    page: { page: 0, size: 20, totalItems: 1, totalPages: 1 },
  });
});

it('says so when the open review can’t be read, and keeps the reviews below', async () => {
  getLatestReview.mockRejectedValue(
    new BackendApiError(500, { code: 'internal_error', requestId: 'req-kyc-1' }),
  );
  await show();
  const open = screen.getByRole('region', { name: 'Open review' });
  expect(within(open).getByRole('alert')).toHaveTextContent('Something went wrong');
  expect(within(open).getByText('Reference: req-kyc-1')).toBeInTheDocument();
  expect(within(open).getByText(/can't be submitted or decided/)).toBeInTheDocument();
  expect(screen.getByRole('table')).toBeInTheDocument();
});

it('says so when what the open review still needs can’t be read', async () => {
  getLatestReview.mockResolvedValue({ ...done, status: 'DUE', completedOn: null, outcome: null });
  getReviewReadiness.mockRejectedValue(
    new BackendApiError(503, { code: 'unavailable', requestId: 'req-kyc-2' }),
  );
  await show();
  const needs = screen.getByRole('region', { name: 'What the review still needs' });
  expect(within(needs).getByText('Reference: req-kyc-2')).toBeInTheDocument();
  expect(within(needs).getByText(/something may still be missing/)).toBeVisible();
  expect(screen.getByRole('table')).toBeInTheDocument();
});

it('says nothing about an open review when there is none', async () => {
  getLatestReview.mockResolvedValue(null);
  await show();
  expect(screen.queryByRole('region', { name: 'Open review' })).toBeNull();
  expect(screen.getByRole('table')).toBeInTheDocument();
});
