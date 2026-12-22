'use client';

import { useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { listPacksForCountry, type PackLookup } from '../../regulatory/pack-actions';
import type { PackOption } from '../../regulatory/pack-contract';

/** What the Country field's pack list shows now: a country's packs, or why there are none to show. */
export type PackStatus =
  | { kind: 'no-country' }
  | { kind: 'loading' }
  | { kind: 'no-access' }
  | { kind: 'failed' }
  | { kind: 'ready'; options: readonly PackOption[]; more: boolean };

/** The country the shown answer is for, and the answer (`null` while it is being read). */
interface PackView {
  country: string;
  lookup: PackLookup | null;
  /** The read in flight is a Retry of the country's failed read. */
  retry?: boolean;
}

/** Derives the status from the form's country and the answer for it; a stale answer reads as loading. */
export function packStatusOf(canRead: boolean, country: string, view: PackView): PackStatus {
  if (!canRead) return { kind: 'no-access' };
  if (country === '') return { kind: 'no-country' };
  if (view.country !== country || view.lookup === null) return { kind: 'loading' };
  const { lookup } = view;
  if (lookup.kind === 'ready') {
    return { kind: 'ready', options: lookup.options, more: lookup.more };
  }
  return lookup.kind === 'forbidden' ? { kind: 'no-access' } : { kind: 'failed' };
}

interface CountryPacksInput {
  /** The country the form starts with (create: none; amend: the stored one). */
  country: string;
  /** Amend's stored country's packs, read on the server by the page. */
  lookup?: PackLookup;
}

/**
 * The per-country pack lookup of the institution wizard. `request` is called from the Country
 * change handler (never from an effect). A request counter drops every answer but the latest, so a
 * slow earlier country never overwrites the later one; ready answers are cached per country. Next
 * runs Server Actions one at a time, so a request waits behind an in-flight save.
 */
export function useCountryPacks({ country, lookup }: CountryPacksInput) {
  const [cache] = useState(() => {
    const entries: [string, PackLookup][] = lookup?.kind === 'ready' ? [[country, lookup]] : [];
    return new Map<string, PackLookup>(entries);
  });
  const [view, setView] = useState<PackView>({ country, lookup: lookup ?? null });
  const latest = useRef(0);

  const request = (next: string, options?: { retry?: boolean }) => {
    latest.current += 1;
    const id = latest.current;
    const cached = cache.get(next);
    if (cached) {
      setView({ country: next, lookup: cached });
      return;
    }
    setView({ country: next, lookup: null, retry: options?.retry === true });
    listPacksForCountry(next).then(
      (answer) => {
        if (id !== latest.current) return;
        if (answer.kind === 'ready') cache.set(next, answer);
        setView({ country: next, lookup: answer });
      },
      (error: unknown) => {
        // A rejected call (offline, a redeploy) is a failed read, not a loading one that never ends.
        unstable_rethrow(error);
        if (id !== latest.current) return;
        setView({ country: next, lookup: { kind: 'unavailable' } });
      },
    );
  };

  return { view, request };
}
