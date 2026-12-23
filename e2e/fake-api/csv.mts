import { problem } from './http.mts';
import type { RunState } from './state.mts';

const EXPORT_LIMIT_PER_MINUTE = 5;

/** One cell as the platform writes it: RFC 4180, with the spreadsheet formula guard. */
export function csvCell(value: string | null): string {
  if (value === null) return '';
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The `tenant-export` policy: 5 files a minute, shared by every export. Counts this one. */
export function countExport(state: RunState): void {
  const now = Date.now();
  const recent = (state.exportTimes ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= EXPORT_LIMIT_PER_MINUTE) {
    throw problem(429, 'rate_limit_exceeded', 'Too many requests.');
  }
  state.exportTimes = [...recent, now];
}
