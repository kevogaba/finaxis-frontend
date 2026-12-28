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
  // Payments (platform #582, `PaymentsDayEndChecks`).
  tills_closed: {
    pass: 'Every till is closed',
    problem: (count) => `${countOf(count, 'till')} still open`,
  },
  vaults_closed: {
    pass: 'Every vault is closed',
    problem: (count) => `${countOf(count, 'vault')} still open`,
  },
  till_variances_decided: {
    pass: 'No cash difference waiting for approval',
    problem: (count) => `${countOf(count, 'cash difference')} waiting for approval`,
  },
  till_cash_returned: {
    pass: 'No cash left in a closed till',
    problem: (count) => `${countOf(count, 'closed till')} still holding cash for the vault`,
  },
  cash_transfers_decided: {
    pass: 'No movement of cash waiting for approval',
    problem: (count) => `${countOf(count, 'movement')} of cash waiting for approval`,
  },
  payout_batches_decided: {
    pass: 'No payment file waiting for approval',
    problem: (count) => `${countOf(count, 'payment file')} waiting for approval`,
  },
  checkoff_credited: {
    pass: 'Every member an employer paid for is credited',
    problem: (count) => `${countOf(count, 'employer payment')} still being shared out to members`,
  },
  statements_imported: {
    pass: 'No statement missing',
    problem: (count) => `${countOf(count, 'statement')} missing for today`,
  },
  suspense_resolved: {
    pass: 'No unidentified money past its last day',
    problem: (count) => `${countOf(count, 'unidentified payment')} past the last day`,
  },
  reconciliation_resolved: {
    pass: 'No difference with a statement past its last day',
    problem: (count) => `${countOf(count, 'difference')} with a statement past the last day`,
  },
  // A sum, not a count: what the clearing account holds is not what waits to be cleared.
  receipts_cleared: {
    pass: 'The receipts clearing account adds up',
    problem: () => "The receipts clearing account doesn't add up. Ask whoever keeps the accounts",
  },
  floats_within_limits: {
    pass: 'Every account is within its limits',
    problem: (count) => `${countOf(count, 'account')} outside the limits set`,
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

/** What a check found, where only its code is known: a request to end a day names nothing else. */
export function problemName(code: string): string {
  return readinessLabel({ code, severity: 'BLOCKING', status: 'FAIL', count: null });
}

/** The checks in the order a person needs them, each group only when it has any. */
export function readinessGroups(
  checks: readonly CobReadinessCheck[],
): { title: string; checks: CobReadinessCheck[] }[] {
  const fails = (check: CobReadinessCheck) =>
    check.severity === 'BLOCKING' && check.status === 'FAIL';
  return [
    { title: 'Still to do', checks: checks.filter(fails) },
    {
      title: 'Worth knowing',
      checks: checks.filter((check) => check.status !== 'PASS' && !fails(check)),
    },
    { title: 'Done', checks: checks.filter(({ status }) => status === 'PASS') },
  ].filter((group) => group.checks.length > 0);
}
