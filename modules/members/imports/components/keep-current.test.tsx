import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh }),
}));
const { KeepCurrent } = await import('./keep-current');

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('KeepCurrent', () => {
  it('reads the page again every few seconds, until it is gone', () => {
    const { unmount } = renderWithProviders(<KeepCurrent />);
    expect(refresh).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    unmount();
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('waits while nobody looks', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    renderWithProviders(<KeepCurrent />);
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});
