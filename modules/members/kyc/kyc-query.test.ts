import { describe, expect, it } from 'vitest';
import { kycQueuePath, kycReviewsHref, parseKycQuery } from './kyc-query';

const query = (text: string) => parseKycQuery(new URLSearchParams(text));

describe('parseKycQuery', () => {
  it('lists every open review unless the address narrows it', () => {
    expect(query('')).toEqual({ page: 0, size: 20 });
    expect(kycQueuePath(query(''))).toBe('/api/v1/kyc-reviews?page=0&size=20');
  });

  it('takes the status, whether it is late and a date, and sends the date as the platform reads it', () => {
    const asked = query(
      'status=PENDING_APPROVAL&overdue=false&due_before=2026-08-31&page=1&size=50',
    );
    expect(kycQueuePath(asked)).toBe(
      '/api/v1/kyc-reviews?status=PENDING_APPROVAL&overdue=false&due_before=31-08-2026&page=1&size=50',
    );
  });

  it('drops what the platform would refuse', () => {
    expect(query('status=COMPLETED&overdue=maybe&due_before=2026-02-31')).toEqual({
      page: 0,
      size: 20,
    });
  });
});

it('kycReviewsHref is the tab of the member’s record', () => {
  expect(kycReviewsHref('m-1')).toBe('/members/m-1/kyc-reviews');
});
