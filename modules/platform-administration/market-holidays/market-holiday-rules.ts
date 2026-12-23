import { z } from 'zod';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { isoToBusinessDate } from '@/lib/business-date';
import { uuidSchema } from '@/lib/api/wire';
import { countryOptions } from '@/modules/platform-administration/tenants/tenant-rules';
import type { MarketHolidayStatus } from './market-holiday-contract';

/**
 * The rules of the platform's market holidays (ADR 0060 Q7). Client-safe: the forms and the Server
 * Actions read the same schemas. The platform decides the future-date rule and the market's
 * validity; the form checks only what it can tell without the platform (a real date, a country on
 * the onboarding list, text lengths in code points).
 */

export const NAME_MAX = 200;
export const SOURCE_MAX = 500;

/** A holder may add, rename and cancel holidays: `market_holiday.manage` with its view, tenant-wide. */
export function canManageMarketHolidays(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['market_holiday.manage']));
}

/** A rename and a cancel are offered only on an ACTIVE holiday, to a holder who may manage. */
export function holidayCanChange(status: MarketHolidayStatus, canManage: boolean): boolean {
  return status === 'ACTIVE' && canManage;
}

/** Why a holiday name is refused, or null when it is a name: 1 to 200 code points, not only space. */
export function holidayNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give the holiday a name.';
  if (Array.from(trimmed).length > NAME_MAX)
    return `Keep the name to ${NAME_MAX} characters or fewer.`;
  return null;
}

const nameSchema = z
  .string()
  .trim()
  .superRefine((value, context) => {
    const problem = holidayNameProblem(value);
    if (problem !== null) context.addIssue({ code: 'custom', message: problem });
  });

const citationSchema = z
  .string()
  .trim()
  .min(1, 'Give the source citation.')
  .refine(
    (value) => Array.from(value).length <= SOURCE_MAX,
    `Keep the source citation to ${SOURCE_MAX} characters or fewer.`,
  );

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The add form: a country on the onboarding list, a real date (`yyyy-MM-dd` from the input), text. */
export const marketHolidayFormSchema = z.object({
  marketCode: z
    .string()
    .refine(
      (code) => countryOptions().some((option) => option.value === code),
      'Choose a market from the list.',
    ),
  holidayDate: z
    .string()
    .regex(ISO_DATE, 'Enter a real date.')
    .refine((value) => isoToBusinessDate(value) !== null, 'Enter a real date.'),
  name: nameSchema,
  sourceCitation: citationSchema,
});

export type MarketHolidayForm = z.infer<typeof marketHolidayFormSchema>;

/** The create body on the wire: the date as `dd-MM-yyyy`, the text trimmed. */
export function marketHolidayBody(form: MarketHolidayForm) {
  return {
    market_code: form.marketCode,
    holiday_date: isoToBusinessDate(form.holidayDate) ?? form.holidayDate,
    name: form.name.trim(),
    source_citation: form.sourceCitation.trim(),
  };
}

/** A rename, as the Server Action receives it: the minted key, the holiday and the new name. */
export const marketHolidayRenameSchema = z.object({
  idempotencyKey: uuidSchema,
  holidayId: uuidSchema,
  name: nameSchema,
});
