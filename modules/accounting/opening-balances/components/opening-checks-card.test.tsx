import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { OpeningProblem } from '../opening-contract';
import { OpeningChecksCard } from './opening-checks-card';

const show = (status: string, problems: OpeningProblem[]) => {
  renderWithProviders(<OpeningChecksCard status={status} problems={problems} />);
};

describe('OpeningChecksCard', () => {
  it('says that nothing would be refused', () => {
    show('DRAFT', []);
    expect(screen.getByText('These can be submitted for approval as they are.')).toBeVisible();
  });

  it('lists what a draft still needs in our words, the lines apart', () => {
    show('DRAFT', [
      { code: 'accounting.fiscal_period_closed', lineNumber: null },
      { code: 'shares.opening_first_payment_invalid', lineNumber: null },
      { code: 'account_not_postable', lineNumber: 4 },
    ]);
    const list = screen.getByRole('list', { name: 'What stands in the way' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(list).toHaveTextContent("The opening date's fiscal period is closed.");
    expect(list).toHaveTextContent("A member's first payment is after the opening date.");
    const lines = screen.getByRole('table', { name: 'Lines to correct' });
    expect(within(lines).getByRole('row', { name: /^4 This account can't take/ })).toBeVisible();
  });

  it('shows the first lines of many, and counts the rest', () => {
    show(
      'DRAFT',
      Array.from({ length: 22 }, (_, index) => ({
        code: 'account_unknown',
        lineNumber: index + 1,
      })),
    );
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(21);
    expect(screen.getByText(/^2 more lines have problems/)).toBeVisible();
  });

  it('tells a checker that approving would be refused', () => {
    show('PENDING_APPROVAL', [{ code: 'accounting.a_new_rule', lineNumber: null }]);
    expect(screen.getByText(/^Approving them now would be refused/)).toBeVisible();
    // A rule this page doesn't know yet is still told, without the platform's words.
    expect(screen.getByRole('listitem')).toHaveTextContent('Another check fails.');
  });
});
