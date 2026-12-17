/**
 * The canonical form of a report's URL (R4). Each wanted key is set, or deleted when its value is
 * `null`. Returns the redirect target when anything changed, and `null` when the URL is already
 * canonical. A change also drops `cursor` and `trail`, so a new window starts at its first page.
 */
export function canonicalReportUrl(
  pathname: string,
  params: URLSearchParams,
  wanted: Readonly<Record<string, string | null>>,
): string | null {
  const next = new URLSearchParams(params);
  let changed = false;
  for (const [key, value] of Object.entries(wanted)) {
    if (value === null) {
      if (params.has(key)) changed = true;
      next.delete(key);
    } else {
      // Compared with the raw value, so an upper-case uuid is rewritten to its canonical form.
      if (params.get(key) !== value) changed = true;
      next.set(key, value);
    }
  }
  if (!changed) return null;
  next.delete('cursor');
  next.delete('trail');
  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** A server-built link to a report page, with `null` and `undefined` values left out. */
export function reportHref(
  pathname: string,
  query: Readonly<Record<string, string | null | undefined>>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined) params.set(key, value);
  }
  const text = params.toString();
  return text ? `${pathname}?${text}` : pathname;
}
