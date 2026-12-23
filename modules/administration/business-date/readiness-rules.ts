import { humanizeEnum } from '@/components/data-display/status-chip';
import type { CobReadiness, CobReadinessCheck } from './business-date-contract';

/**
 * How each platform readiness check reads (platform #168, #362, #363). A check is labelled by its
 * `code`, never by the backend's `detail`. `fail` serves FAIL and WARN alike: a WARN reads as the
 * problem it found, the chip beside it says how serious it is.
 */
const LABELS: Record<string, { pass: string; problem: (count: number | null) => string }> = {
  business_date_open: {
    pass: 'Business date is open',
    problem: () => "Business date isn't open",
  },
  organisation_active: {
    pass: 'Institution is active',
    problem: () => "Institution isn't active",
  },
  manual_journals_pending_approval: {
    pass: 'No manual journals waiting for approval',
    problem: (count) => `${countOf(count, 'manual journal')} waiting for approval`,
  },
  manual_journals_draft: {
    pass: 'No manual journals in draft',
    problem: (count) => `${countOf(count, 'manual journal')} still in draft`,
  },
  reconciliation_breaks: {
    pass: 'No reconciliation breaks',
    problem: (count) => countOf(count, 'reconciliation break'),
  },
  reconciliation_tolerance_matches: {
    pass: 'No reconciliations accepted within a tolerance',
    problem: (count) => `${countOf(count, 'reconciliation')} accepted within a tolerance`,
  },
  // One failure code for three causes (no period covers the day, it isn't open yet, it is closed):
  // the platform tells them apart only in `detail`, so the copy names all three.
  next_business_date_period_open: {
    pass: "The next business date's fiscal period is open",
    problem: () =>
      "The next business date has no open fiscal period (none covers it, or it isn't open yet, or it is closed)",
  },
  // Advisory. PASS also means "no year is due to close", so it never says an account exists.
  retained_earnings_account_designated: {
    pass: 'Nothing missing for the year-end close',
    problem: () =>
      'A fiscal year is due to close, but no active account has the retained earnings designation',
  },
};

function countOf(count: number | null, noun: string): string {
  if (count === null) return `${humanizeEnum(noun)}s`;
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** The check's sentence, for its current result. An unknown code reads generically. */
export function readinessLabel(check: CobReadinessCheck): string {
  const label = LABELS[check.code];
  if (!label) return `Check ${check.code.replaceAll('_', ' ')}`;
  return check.status === 'PASS' ? label.pass : label.problem(check.count);
}

/** The checks that fail and block (`ready` is false exactly while one exists). */
export function failingBlockingChecks(readiness: CobReadiness): CobReadinessCheck[] {
  return readiness.checks.filter(
    (check) => check.severity === 'BLOCKING' && check.status === 'FAIL',
  );
}

/** The Start close of business dialog's warning, or null when nothing blocks. Plain text, so it
 * crosses the server/client boundary as a primitive. */
export function startWarning(readiness: CobReadiness | null): string | null {
  if (!readiness) return null;
  const failing = failingBlockingChecks(readiness);
  if (failing.length === 0) return null;
  const labels = failing.map(readinessLabel).join('; ');
  return `${failing.length === 1 ? '1 blocking check is' : `${failing.length} blocking checks are`} failing: ${labels}. The platform allows starting anyway, but the scheduled advance waits until ${failing.length === 1 ? 'it passes' : 'they pass'}.`;
}
