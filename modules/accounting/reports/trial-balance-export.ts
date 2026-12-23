/** The platform's limits on one trial balance file. */
const MAX_ACCOUNTS = 10_000;

/** What the page says for each way the export can be refused, keyed by the handler's answer. */
export function trialBalanceExportFailure(status: number, code: string | null): string {
  if (code === 'accounting.report_export_too_large') {
    return `The file would hold more than ${MAX_ACCOUNTS.toLocaleString('en')} accounts. Choose one branch and try again.`;
  }
  if (status === 429) {
    return "You've exported 5 files in the last minute. Wait a minute, then try again.";
  }
  if (status === 401) return 'Your session has expired. Sign in again.';
  if (status === 403) return "You can't export this trial balance.";
  if (status === 400 || status === 422) {
    return "This report can't be exported with these dates. Check them and try again.";
  }
  return "We couldn't prepare the file. Try again in a moment.";
}
