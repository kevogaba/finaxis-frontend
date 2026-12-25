import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { Employer } from '../employer-contract';
import { EmployerTable } from './employer-table';

const EMPLOYER: Employer = {
  id: '2a000000-0000-4000-8000-000000000003',
  code: 'EXT',
  name: 'Example Transport',
  checkOffCode: null,
  status: 'ACTIVE',
  proposedName: null,
  proposedCheckOffCode: null,
  proposedStatus: 'INACTIVE',
  proposedBy: 'me',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  proposalWithdrawn: false,
  rowVersion: 2,
};

describe('EmployerTable', () => {
  it('links the name, and names what waits beside the status it has now', () => {
    renderWithProviders(<EmployerTable employers={[EMPLOYER]} />);
    const cells = within(screen.getByRole('table', { name: 'Employers' })).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      'Example Transport',
      'EXT',
      'None',
      'Active',
      'Deactivation',
    ]);
    expect(screen.getByRole('link', { name: 'Example Transport' })).toHaveAttribute(
      'href',
      `/members/employers/${EMPLOYER.id}`,
    );
  });
});
