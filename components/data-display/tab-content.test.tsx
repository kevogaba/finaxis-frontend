import { render, screen } from '@testing-library/react';
import { use } from 'react';
import { expect, it, vi } from 'vitest';
import { TabContent } from './tab-content';

vi.mock('next/navigation', () => ({ usePathname: () => '/record/users' }));

const never = new Promise<string>(() => undefined);
function Pending() {
  return use(never);
}

it('shows the tab', () => {
  render(<TabContent>Rows</TabContent>);
  expect(screen.getByText('Rows')).toBeInTheDocument();
});

it('shows a section skeleton while the tab loads', () => {
  render(
    <TabContent>
      <Pending />
    </TabContent>,
  );
  expect(screen.getByRole('status')).toHaveAttribute('data-skeleton', 'section');
});
