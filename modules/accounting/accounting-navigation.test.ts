import { describe, expect, it } from 'vitest';
import { visibleNavigationItems } from '@/components/shell/workspace-navigation';
import { accountingNavigationItems } from './accounting-navigation';

describe('accountingNavigationItems', () => {
  it('holds exactly the slice-1 Overview item, with no requiresAny', () => {
    expect(accountingNavigationItems).toHaveLength(1);
    const [overview] = accountingNavigationItems;
    expect(overview).toBeDefined();
    expect(overview?.href).toBe('/accounting');
    expect(overview?.label).toBe('Overview');
    expect(overview?.requiresAny).toBeUndefined();
  });

  it('keeps every item href under /accounting', () => {
    for (const item of accountingNavigationItems) {
      expect(item.href.startsWith('/accounting')).toBe(true);
    }
  });

  it('shows Overview to a holder with no accounting permission', () => {
    expect(
      visibleNavigationItems(accountingNavigationItems, { permissions: [] }).map(
        (item) => item.label,
      ),
    ).toEqual(['Overview']);
  });
});
