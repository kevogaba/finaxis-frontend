import { proxyFile } from '@/lib/api/file-proxy';
import { trialBalanceExportPath } from '@/modules/accounting/reports/report-service';

/**
 * Same-origin trial balance CSV. The platform is the authority on `accounting_report.export` with
 * its view, at the branch or tenant-wide, on the window, the 10,000 accounts and the 5 files a minute.
 */
export async function GET(request: Request): Promise<Response> {
  return await proxyFile(() => trialBalanceExportPath(new URL(request.url).searchParams));
}
