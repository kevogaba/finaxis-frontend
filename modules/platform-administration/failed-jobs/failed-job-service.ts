import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { failedJobPageSchema } from './failed-job-contract';
import { failedJobListApiPath } from './failed-job-rules';

/** One bounded page of the failed jobs of every institution (`background_job.view`). */
export function listFailedJobs(params: URLSearchParams) {
  return apiGet(failedJobListApiPath(params), failedJobPageSchema);
}
