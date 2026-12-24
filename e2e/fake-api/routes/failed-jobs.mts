import { requireContext, requirePermission, requirePlatformContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { UUID_PATTERN } from './business-calendar.mts';

/**
 * The failed background jobs of every institution (platform ADR 0063 decision 13,
 * `PlatformFailedJobController`). As on the platform, a path id and a body are bound before the gate,
 * the permission comes before the platform context, and a job leaves the list once queued again.
 * One job's rerun answers 202 with no body at all.
 */
const VIEW = 'background_job.view';
const RERUN = 'background_job.rerun';
const RERUN_LIMIT = 1000;

function gate(context: RouteContext, code: string): void {
  const access = requireContext(context);
  requirePermission(access, code);
  requirePlatformContext(access);
}

function text(body: Record<string, unknown>, key: string, maximum: number): string {
  const value = stringField(body, key, { required: false });
  if (value === null || value.trim() === '' || value.length > maximum) {
    throw problem(400, 'validation_failed', 'Validation failed.');
  }
  return value;
}

function listJobs(context: RouteContext): void {
  gate(context, VIEW);
  const jobs = [...(context.state.failedJobs ?? [])].sort((a, b) =>
    b.failedAt.localeCompare(a.failedAt),
  );
  const items = jobs.map((job) => ({
    id: job.id,
    kind: job.kind,
    failure: job.failure,
    failed_at: job.failedAt,
    failures: job.failures,
  }));
  sendJson(context.res, 200, pageOf(items, context.query));
}

async function rerunJob(context: RouteContext): Promise<void> {
  const jobId = context.params.job_id ?? '';
  if (!UUID_PATTERN.test(jobId)) throw problem(400, 'invalid_parameter', 'Invalid job_id.');
  const raw = await readBody(context.req);
  text(objectBody(raw, ['reason']), 'reason', 500);
  gate(context, RERUN);
  sendIdempotentWith(context, raw, () => {
    const { state } = context;
    const failed = state.failedJobs ?? [];
    if (!failed.some((job) => job.id === jobId)) {
      // The platform tells a job it never had (404) from one that is not failed any more (409).
      throw (state.rerunJobIds ?? []).includes(jobId)
        ? problem(409, 'conflict', 'The job is not failed: it is waiting, running or finished.')
        : problem(404, 'resource_not_found', 'The requested resource was not found.');
    }
    state.failedJobs = failed.filter((job) => job.id !== jobId);
    state.rerunJobIds = [...(state.rerunJobIds ?? []), jobId];
    return { status: 202, body: undefined };
  });
}

async function rerunKind(context: RouteContext): Promise<void> {
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['kind', 'reason']);
  const kind = text(body, 'kind', 100);
  text(body, 'reason', 500);
  gate(context, RERUN);
  sendIdempotentWith(context, raw, () => {
    const { state } = context;
    const failed = state.failedJobs ?? [];
    const matching = failed.filter((job) => job.kind === kind);
    const queued = new Set(matching.slice(0, RERUN_LIMIT).map((job) => job.id));
    state.failedJobs = failed.filter((job) => !queued.has(job.id));
    state.rerunJobIds = [...(state.rerunJobIds ?? []), ...queued];
    return {
      status: 200,
      body: { requeued: queued.size, more: matching.length > RERUN_LIMIT },
    };
  });
}

export const failedJobRoutes: Route[] = [
  route('GET', '/api/v1/platform/failed-jobs', listJobs),
  route('POST', '/api/v1/platform/failed-jobs/rerun', rerunKind),
  route('POST', '/api/v1/platform/failed-jobs/:job_id/rerun', rerunJob),
];
