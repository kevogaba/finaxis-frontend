import { proxyCsv } from '@/lib/api/csv-proxy';
import { exportQuery } from '@/modules/administration/audit/audit-export';

/**
 * Same-origin audit CSV. The platform is the authority on `audit.export` + `audit.view` (a named
 * 403, checked before it validates anything), the window and the 10,000-row cap.
 */
export async function GET(request: Request): Promise<Response> {
  return await proxyCsv(() => {
    const query = exportQuery(new URL(request.url).searchParams);
    return `/api/v1/tenant/audit-events/export?${query.toString()}`;
  });
}
