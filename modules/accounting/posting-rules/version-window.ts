import { formatBusinessDate } from '@/lib/format';
import { fromWireDate } from '@/lib/accounting/wire-date';
import type { VersionSummary } from './posting-rule-contract';

/** Every approved version, superseded and retired ones included, answers for its own dates. */
const APPROVED: readonly string[] = ['ACTIVE', 'SUPERSEDED', 'RETIRED'];

export type WindowState = 'none' | 'future' | 'current' | 'past' | 'unknown';

type Dated = Pick<VersionSummary, 'status' | 'effectiveFrom' | 'effectiveTo'>;

/** Where the business date falls in the version's dates. `none`: not approved, so it answers for no
 * date. `unknown`: no business date to compare with. */
export function windowState(version: Dated, businessDate: string | null): WindowState {
  if (!APPROVED.includes(version.status)) return 'none';
  if (businessDate === null) return 'unknown';
  const today = fromWireDate(businessDate);
  if (today < fromWireDate(version.effectiveFrom)) return 'future';
  if (version.effectiveTo !== null && today > fromWireDate(version.effectiveTo)) return 'past';
  return 'current';
}

const day = (wire: string) => formatBusinessDate(wire, 'short');

/** The window as a sentence fragment: what the version does today, not what its status is called. */
export function windowLabel(version: Dated, businessDate: string | null): string {
  switch (windowState(version, businessDate)) {
    case 'none':
      return 'Not in force';
    case 'future':
      return `Starts on ${day(version.effectiveFrom)}`;
    case 'past':
      return `Ended on ${day(version.effectiveTo ?? version.effectiveFrom)}`;
    case 'current':
      return version.effectiveTo === null
        ? 'In force'
        : `In force until ${day(version.effectiveTo)}`;
    case 'unknown':
      return version.effectiveTo === null
        ? `From ${day(version.effectiveFrom)}`
        : `${day(version.effectiveFrom)} to ${day(version.effectiveTo)}`;
  }
}

/**
 * What approving a pending version would do, and what the platform would refuse it for, from the
 * versions the page read. The platform checks the start date only at approval, so the submitter is
 * warned with the same sentence.
 */
export function startDateProblem(
  version: Dated,
  others: readonly Dated[],
  businessDate: string | null,
): string | null {
  const head = others.find((other) => other.status === 'ACTIVE' && other.effectiveTo === null);
  if (head === undefined) return null;
  const start = fromWireDate(version.effectiveFrom);
  if (start <= fromWireDate(head.effectiveFrom)) {
    return `This version starts on ${day(version.effectiveFrom)}, but the current one started on ${day(head.effectiveFrom)}. A new version must start later, so it can't be approved with this date.`;
  }
  if (businessDate !== null && start <= fromWireDate(businessDate)) {
    return `This version starts on ${day(version.effectiveFrom)}, which is not after the business date, ${day(businessDate)}. A version that replaces another must start later, so it can't be approved with this date.`;
  }
  return null;
}
