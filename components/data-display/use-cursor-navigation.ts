import { advanceCursor, resetCursor, retreatCursor } from '@/lib/api/cursor-paging';
import { useListNavigation } from './use-list-navigation';

/** Keyset list navigation: every URL rewrite goes through `useListNavigation()`. */
export function useCursorNavigation() {
  const go = useListNavigation();

  return {
    next: (nextCursor: string) => {
      go((params) => {
        advanceCursor(params, nextCursor);
      });
    },
    previous: () => {
      go((params) => {
        retreatCursor(params);
      });
    },
    setSize: (size: number) => {
      go((params) => {
        params.set('size', String(size));
        resetCursor(params);
      });
    },
    first: () => {
      go((params) => {
        resetCursor(params);
      });
    },
  };
}
