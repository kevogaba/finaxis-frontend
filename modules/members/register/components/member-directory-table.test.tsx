import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import { MemberDirectoryTable } from './member-directory-table';

describe('MemberDirectoryTable', () => {
  it('opens a member’s record from their name', () => {
    renderWithProviders(
      <MemberDirectoryTable
        rows={[
          {
            branch: 'Head Office',
            member: {
              id: '1e000000-0000-4000-8000-000000000001',
              memberNumber: null,
              memberType: 'INDIVIDUAL',
              status: 'ACTIVE',
              homeBranchId: '08000000-0000-4000-8000-000000000001',
              displayName: 'Achieng Sample',
              rowVersion: 3,
            },
          },
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Achieng Sample' })).toHaveAttribute(
      'href',
      '/members/1e000000-0000-4000-8000-000000000001',
    );
    expect(screen.getByText('Not issued')).toBeInTheDocument();
  });
});
