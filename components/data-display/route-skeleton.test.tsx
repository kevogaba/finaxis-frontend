import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { RouteSkeleton, shapeFor } from './route-skeleton';

vi.mock('next/navigation', () => ({ usePathname: () => '/accounting/fiscal/abc' }));

describe('RouteSkeleton', () => {
  it.each([
    ['/accounting/fiscal', 'list'],
    ['/accounting/fiscal/new', 'form'],
    ['/accounting/fiscal/abc', 'record'],
    ['/accounting/fiscal/periods/abc', 'record'],
    ['/accounting/fiscal/abc/periods/new', 'form'],
  ])('%s loads as a %s', (pathname, shape) => {
    expect(shapeFor(pathname, '/accounting/fiscal', 'list')).toBe(shape);
  });

  it('loads a tab of the section like the section itself', () => {
    const tabs = ['/accounting/accounts/unclassified'];
    expect(
      shapeFor('/accounting/accounts/unclassified', '/accounting/accounts', 'list', tabs),
    ).toBe('list');
  });

  it('announces itself once, in the shape of the address', () => {
    renderWithProviders(<RouteSkeleton base="/accounting/fiscal" />);
    const status = screen.getByRole('status', { name: 'Loading page' });
    expect(status).toHaveAttribute('data-skeleton', 'record');
  });
});
