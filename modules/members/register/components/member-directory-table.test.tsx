import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import type { MemberSummary } from '../member-contract';
import { MemberDirectoryTable } from './member-directory-table';

const MEMBER: MemberSummary = {
  id: '1e000000-0000-4000-8000-000000000001',
  memberNumber: null,
  memberType: 'INDIVIDUAL',
  status: 'ACTIVE',
  homeBranchId: '08000000-0000-4000-8000-000000000001',
  homeBranchName: 'Head Office',
  displayName: 'Achieng Sample',
  createdAt: '2026-01-12T22:30:00Z',
  rowVersion: 3,
};
const columns = () => screen.getAllByRole('columnheader').map(({ textContent }) => textContent);

describe('MemberDirectoryTable', () => {
  it('opens a member’s record from their name, and names their branch', () => {
    renderWithProviders(<MemberDirectoryTable members={[MEMBER]} />);
    expect(screen.getByRole('link', { name: 'Achieng Sample' })).toHaveAttribute(
      'href',
      '/members/1e000000-0000-4000-8000-000000000001',
    );
    expect(screen.getByText('Not issued')).toBeInTheDocument();
    expect(screen.getByText('Head Office')).toBeInTheDocument();
    expect(columns()).toEqual(['Name', 'Member number', 'Type', 'Branch', 'Status']);
  });

  it('says when an application was started, on the institution’s own day', () => {
    renderWithProviders(<MemberDirectoryTable members={[MEMBER]} startedIn="Africa/Nairobi" />);
    expect(columns()).toEqual(['Name', 'Type', 'Branch', 'Started']);
    expect(screen.getByText('13 Jan 2026')).toBeInTheDocument();
  });
});
