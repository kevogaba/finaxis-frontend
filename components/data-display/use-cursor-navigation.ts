import {
  advanceCursor,
  advanceCursorWithoutTrail,
  resetCursor,
  retreatCursor,
} from '@/lib/api/cursor-paging';
import { useListNavigation } from './use-list-navigation';

/** Keyset list navigation: every URL rewrite goes through `useListNavigation()`. */
export function useCursorNavigation() {
  const go = useListNavigation();

  return {
    /** `fromFirst` drops a refused URL cursor and trail first, so the new trail starts at page one. */
    next: (nextCursor: string, fromFirst = false) => {
      go((params) => {
        if (fromFirst) resetCursor(params);
        advanceCursor(params, nextCursor);
      });
    },
    /** Next for a list that keeps one token in the URL (R7): no trail grows, so First page is the way back. */
    nextWithoutTrail: (nextCursor: string) => {
      go((params) => {
        advanceCursorWithoutTrail(params, nextCursor);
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
