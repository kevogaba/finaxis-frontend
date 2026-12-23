import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { describeProblem } from '@/lib/api/problem';
import { BackendApiError } from '@/auth/backend-api';
import { renderWithProviders } from '@/test/test-utils';
import { ClassificationCard } from './classification-card';

const failed = { ok: false as const, problem: describeProblem(new BackendApiError(503)) };

describe('ClassificationCard', () => {
  it('says when the required lines could not be read, and still shows the lines held', () => {
    renderWithProviders(<ClassificationCard held={{ ok: true, value: [] }} missing={failed} />);
    expect(
      screen.getByText(/couldn't check which lines your regulatory pack requires/),
    ).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(failed.problem.message);
    expect(screen.getByText(/isn't on any statement/)).toBeVisible();
  });

  it('names the schemes without a line', () => {
    renderWithProviders(
      <ClassificationCard
        held={{ ok: true, value: [] }}
        missing={{ ok: true, value: ['CASH_FLOW'] }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Cash flow statement');
  });
});
