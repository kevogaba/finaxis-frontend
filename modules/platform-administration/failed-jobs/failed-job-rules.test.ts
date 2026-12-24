import { describe, expect, it } from 'vitest';
import {
  canRerunJobs,
  failureText,
  failedJobListApiPath,
  jobKindLabel,
  rerunKindMessage,
} from './failed-job-rules';
import { failedJobPageSchema, rerunKindResponseSchema } from './failed-job-contract';

const holder = (codes: string[]) => ({ permissions: codes, tenantPermissions: codes });

describe('failed jobs', () => {
  it('reads a page as the platform sends it', () => {
    const page = failedJobPageSchema.parse({
      items: [
        {
          id: '1c000000-0000-4000-8000-000000000001',
          kind: 'KeycloakUserProvisioning',
          failure: 'IDENTITY_PROVIDER_FAILED:UNAVAILABLE',
          failed_at: '2026-12-23T10:28:00Z',
          failures: 21,
        },
      ],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items[0]).toEqual({
      id: '1c000000-0000-4000-8000-000000000001',
      kind: 'KeycloakUserProvisioning',
      failure: 'IDENTITY_PROVIDER_FAILED:UNAVAILABLE',
      failedAt: '2026-12-23T10:28:00Z',
      failures: 21,
    });
    expect(rerunKindResponseSchema.parse({ requeued: 3, more: true })).toEqual({
      requeued: 3,
      more: true,
    });
  });

  it('asks for one page', () => {
    expect(failedJobListApiPath(new URLSearchParams('page=2&size=20'))).toBe(
      '/api/v1/platform/failed-jobs?page=2&size=20',
    );
    expect(failedJobListApiPath(new URLSearchParams())).toBe(
      '/api/v1/platform/failed-jobs?page=0&size=10',
    );
  });

  it('says what a job does, and spells out a kind it does not know', () => {
    expect(jobKindLabel('SendWelcomeEmail')).toBe('Send a welcome email');
    expect(jobKindLabel('RebuildSearchIndex')).toBe('Rebuild search index');
    expect(jobKindLabel('constructor')).toBe('Constructor');
  });

  it('explains a failure by its kind, and leaves an unknown one unexplained', () => {
    expect(failureText('IDENTITY_PROVIDER_FAILED:UNAVAILABLE')).toMatch(/down or too slow/);
    expect(failureText('REJECTED')).toMatch(/refused/);
    expect(failureText('NullPointerException')).toBeNull();
    expect(failureText('toString')).toBeNull();
  });

  it('says how many jobs were queued, and that more are left', () => {
    expect(rerunKindMessage({ requeued: 0, more: false })).toBe(
      'No failed job of this kind was left to run',
    );
    expect(rerunKindMessage({ requeued: 1, more: false })).toBe('1 job queued to run again');
    expect(rerunKindMessage({ requeued: 1000, more: true })).toBe(
      '1,000 jobs queued to run again. More of this kind are left, so run them all again',
    );
  });

  it('lets only a holder of both permissions run jobs', () => {
    expect(canRerunJobs(holder(['background_job.view', 'background_job.rerun']))).toBe(true);
    expect(canRerunJobs(holder(['background_job.rerun']))).toBe(false);
    expect(canRerunJobs(holder(['background_job.view']))).toBe(false);
  });
});
