const PREFIX = 'accounting.';

/** Keyed by the problem code without its `accounting.` prefix. */
type Readiness = Partial<Record<string, { formError: string }>>;

/** The causes a close and a close approval share (C.5); the not-ended sentence differs per action. */
const READINESS_COMMON: Readiness = {
  fiscal_period_previous_not_closed: {
    formError: 'An earlier period is still open. Close it first.',
  },
  fiscal_period_pending_manual_journals: {
    formError:
      'Manual journals in this period are still drafts or awaiting approval. Post or cancel them first.',
  },
  // No screen resolves a break until a product module brings a sub-ledger, so none is promised.
  fiscal_period_reconciliation_break: {
    formError:
      "A control account doesn't agree with its sub-ledger, so this period can't be closed. The app can't clear the difference yet. Contact support.",
  },
  fiscal_period_trial_balance_unbalanced: {
    formError: "This period's trial balance doesn't balance. Correct it before closing.",
  },
  business_date_unavailable: {
    formError: "The organisation's business date can't be read right now. Try again in a moment.",
  },
  inter_branch_not_zero: {
    formError:
      "The inter-branch account doesn't come to zero across your branches on this period's last day. Contact support.",
  },
  fx_revaluation_not_current: {
    formError:
      "This period's FX revaluation is missing or out of date. Open FX revaluation on the period and run it first.",
  },
  fx_revaluation_closing_rate_missing: {
    formError:
      'An approved closing exchange rate for the last day of this period is missing. FX revaluation on the period shows which currencies need one.',
  },
  // The year's final period closes the year (platform ADR 0059).
  fiscal_year_has_open_period: {
    formError:
      'This is the last period of the fiscal year, and another period of the year is still open. Close every other period first.',
  },
  retained_earnings_account_missing: {
    formError:
      'This is the last period of the fiscal year, and closing it needs an active account with the Retained earnings designation. Set one up in the chart of accounts first.',
  },
  year_end_close_scope_too_large: {
    formError:
      'More than 2,000 income and expense accounts in one branch need closing, which is more than the platform allows. Contact support.',
  },
};

export const CLOSE_READINESS: Readiness = {
  ...READINESS_COMMON,
  fiscal_period_not_ended: {
    formError:
      "This period hasn't ended yet. Tick “Close before the period ends” to close it early.",
  },
};

export const APPROVE_READINESS: Readiness = {
  ...READINESS_COMMON,
  fiscal_period_not_ended: {
    formError: "This period hasn't ended, and the request didn't ask to close it early.",
  },
};

/**
 * A sentence for a cause that would refuse the close now. A year's last period is never closed
 * early, so nothing there names the tick.
 */
export function closeProblemMessage(
  code: string,
  act: 'ask' | 'approve',
  closesYear: boolean,
): string {
  const bare = code.startsWith(PREFIX) ? code.slice(PREFIX.length) : code;
  if (closesYear && bare === 'fiscal_period_not_ended') {
    return "This period hasn't ended yet, and a year's last period can't close early.";
  }
  const causes = act === 'ask' ? CLOSE_READINESS : APPROVE_READINESS;
  return (
    (Object.hasOwn(causes, bare) ? causes[bare]?.formError : undefined) ??
    'Another check fails. Ask an administrator to look at the period.'
  );
}
