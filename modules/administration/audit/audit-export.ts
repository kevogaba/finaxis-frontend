/** The audit search's filters the export accepts, as the platform names them (platform #167). The
 * route handler forwards these and nothing else; `page` and `size` are not among them. */
export const AUDIT_EXPORT_FILTERS = [
  'entity_type',
  'entity_id',
  'actor_id',
  'subject_user_id',
  'action',
  'action_prefix',
  'occurred_from',
  'occurred_to',
  'outcome',
  'severity',
  'min_severity',
  'branch_id',
  'q',
  'actor_type',
  'actor_subject',
  'sort_dir',
] as const;

/** The platform's window and size limits (ADR 0039). */
export const AUDIT_EXPORT_MAX_DAYS = 31;
export const AUDIT_EXPORT_MAX_ROWS = 10_000;

const DAY_MS = 86_400_000;

/**
 * The query string the export handler forwards: only whitelisted, non-blank filters.
 * Pure, so the handler and its test share it.
 */
export function exportQuery(source: URLSearchParams): URLSearchParams {
  const forwarded = new URLSearchParams();
  for (const key of AUDIT_EXPORT_FILTERS) {
    const value = source.get(key)?.trim();
    if (value) forwarded.set(key, value);
  }
  return forwarded;
}

/** Why a From/To pair can't be exported, or null. Both are ISO instants. */
export function exportWindowError(from: string, to: string): string | null {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end)) return 'Set both From and To.';
  if (end < start) return 'To must be after From.';
  if (end - start > AUDIT_EXPORT_MAX_DAYS * DAY_MS) {
    return `Keep the window to ${AUDIT_EXPORT_MAX_DAYS} days or less.`;
  }
  return null;
}

/** What the dialog says for each way an export can be refused, keyed by the handler's answer. */
export function exportFailureMessage(status: number, code: string | null): string {
  if (code === 'audit.export_too_large') {
    return `More than ${AUDIT_EXPORT_MAX_ROWS.toLocaleString('en')} events match. Narrow the dates or filters and try again.`;
  }
  if (status === 429) {
    return "You've exported 5 files in the last minute. Wait a minute, then try again.";
  }
  if (status === 400) return 'Set From and To, and keep the window to 31 days or less.';
  if (status === 401) return 'Your session has expired. Sign in again.';
  if (status === 403) return "You can't export the audit trail in this context.";
  return "We couldn't prepare the file. Try again in a moment.";
}
