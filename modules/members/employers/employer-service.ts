import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SelectOption } from '@/lib/countries';
import { employerOptionPageSchema, employerPageSchema, employerSchema } from './employer-contract';
import { employerListApiPath, type EmployerQuery } from './employer-query';

/** One page of employers, by code. */
export function listEmployers(query: EmployerQuery) {
  return apiGet(employerListApiPath(query), employerPageSchema);
}

/** One employer, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getEmployer = cache(async (employerId: string) => {
  return await apiGet(`/api/v1/tenant/employers/${uuidSchema.parse(employerId)}`, employerSchema);
});

const CHOICE_PAGE_SIZE = 100;
const CHOICE_PAGE_CEILING = 5;

export interface EmployerChoices {
  options: SelectOption[];
  /** The read stopped at its ceiling with more employers beyond it. */
  capped: boolean;
}

interface OptionPage {
  items: readonly { id: string; name: string; code: string }[];
  page: { hasNext: boolean };
}

async function employerChoices(read: (page: number) => Promise<OptionPage>) {
  const options: SelectOption[] = [];
  let capped = false;
  for (let page = 0; page < CHOICE_PAGE_CEILING; page += 1) {
    const result = await read(page);
    options.push(
      ...result.items.map(({ id, name, code }) => ({ value: id, label: `${name} (${code})` })),
    );
    if (!result.page.hasNext) break;
    capped = page === CHOICE_PAGE_CEILING - 1;
  }
  return { options: options.sort((a, b) => a.label.localeCompare(b.label)), capped };
}

/** The active employers a member can be linked to, by name: at most 500. Who captures members may
 * read them without the employer register. */
export const activeEmployerOptions = (): Promise<EmployerChoices> =>
  employerChoices((page) =>
    apiGet(
      `/api/v1/tenant/employers/capture-options${toQueryString({ page, size: CHOICE_PAGE_SIZE })}`,
      employerOptionPageSchema,
    ),
  );

/** The same choices from the register itself, for who holds `employer.view` and may not capture
 * members: a cashier recording an employer's payment, or whoever prepares its deductions. */
export const registeredEmployerOptions = (): Promise<EmployerChoices> =>
  employerChoices((page) => listEmployers({ status: 'ACTIVE', page, size: CHOICE_PAGE_SIZE }));
