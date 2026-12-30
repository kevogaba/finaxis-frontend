import 'server-only';
import { cache } from 'react';
import { canAnywhere, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import {
  registeredEmployerOptions,
  type EmployerChoices,
} from '@/modules/members/employers/employer-service';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import { employerNames, namedParts } from '../receipts/receipt-service';
import { cyclePageSchema, cycleSchema, listLinePageSchema, type ListLine } from './cycle-contract';
import {
  CYCLES_API,
  cyclesApi,
  listLinesApi,
  type CycleQuery,
  type ListLineQuery,
} from './cycle-query';

/** One page of months, the latest first. */
export const listCycles = (query: CycleQuery) => apiGet(cyclesApi(query), cyclePageSchema);

export const getCycle = cache(async (cycleId: string) => {
  return await apiGet(`${CYCLES_API}/${uuidSchema.parse(cycleId)}`, cycleSchema);
});

/** One page of what each member should pay, or of who was left out. */
export async function listListLines(cycleId: string, query: ListLineQuery) {
  return await apiGet(listLinesApi(uuidSchema.parse(cycleId), query), listLinePageSchema);
}

/** The active employers the list can be narrowed to, with the one it is narrowed to. None for a
 * reader who can't see employers. */
export async function employerFilter(
  holder: PermissionHolder,
  applied: string | undefined,
): Promise<EmployerChoices> {
  const none: EmployerChoices = { options: [], capped: false };
  if (!canAnywhere(holder, EMPLOYER_VIEW)) return none;
  const read = await load(registeredEmployerOptions());
  const { options, capped } = read.ok ? read.value : none;
  if (applied === undefined || options.some(({ value }) => value === applied)) {
    return { options, capped };
  }
  const names = await employerNames([applied], holder);
  const label = names.get(applied) ?? `Employer ${shortId(applied)}`;
  return { options: [{ value: applied, label }, ...options], capped };
}

export type NamedListLine = ListLine & { payment: string };

/** The lines with what each pays by name. A product is read once, however many members pay it. */
export async function namedLines(
  lines: readonly ListLine[],
  holder: PermissionHolder,
): Promise<NamedListLine[]> {
  const parts = new Map(
    lines.flatMap(({ pays }) => (pays === null ? [] : [[pays.reference, pays] as const])),
  );
  const named = await namedParts([...parts.values()], holder);
  const names = new Map(named.map(({ reference, name }) => [reference, name]));
  return lines.map((line) => ({
    ...line,
    payment: (line.pays && names.get(line.pays.reference)) ?? '',
  }));
}
