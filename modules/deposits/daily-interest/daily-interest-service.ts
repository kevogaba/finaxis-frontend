import 'server-only';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { familyInfo } from '../families';
import { interestDayPageSchema } from './daily-interest-contract';

/** The days of one savings product, the newest first. */
export const listInterestDays = (
  productId: string,
  { page, size }: { page: number; size: number },
) =>
  apiGet(
    `${familyInfo('savings').productsApi}/${uuidSchema.parse(productId)}/interest-runs${toQueryString({ page, size })}`,
    interestDayPageSchema,
  );
