import { compareAmounts, isPositiveAmount, sumAmounts } from '@/lib/accounting/money';

/** What the shape checks need of a leg: the form's values and a stored leg both give it. */
export interface ShapeLeg {
  side: string | null;
  amountSource: string | null;
  percentage: string;
  isResidual: boolean;
  isRounding: boolean;
}

const HUNDRED = '100';
const PERCENTAGE = /^\d{1,3}(\.\d{1,6})?$/;

/** Whether the text is a share the platform takes: more than 0, at most 100, six decimals. */
export function isShare(value: string): boolean {
  return PERCENTAGE.test(value) && isPositiveAmount(value) && compareAmounts(value, HUNDRED) <= 0;
}

/** The distinct amounts the legs draw on, in leg order: exactly the ones a posting must supply. */
export function amountSourcesOf(legs: readonly Pick<ShapeLeg, 'amountSource'>[]): string[] {
  return [
    ...new Set(
      legs.flatMap((leg) =>
        leg.amountSource === null || leg.amountSource === '' ? [] : [leg.amountSource],
      ),
    ),
  ];
}

const SIDE_NAME = { DEBIT: 'debit', CREDIT: 'credit' } as const;
type Side = keyof typeof SIDE_NAME;
const SIDES: readonly Side[] = ['DEBIT', 'CREDIT'];

/** The whole share a side takes of one amount: a leg that takes the rest makes it all of it. */
function sideShare(legs: readonly ShapeLeg[], side: Side): string {
  const own = legs.filter((leg) => leg.side === side);
  return own.some((leg) => leg.isResidual) ? HUNDRED : sumAmounts(own.map((leg) => leg.percentage));
}

/**
 * Why no posting could ever use these legs, in the platform's words made plain
 * (`PostingRulePolicy.requireWellFormed`). A draft may be saved with any of these; a preview, a
 * submission and an approval are refused. Empty when the legs are sound. Every share must be valid.
 */
export function legShapeProblems(all: readonly ShapeLeg[]): string[] {
  const legs = all.filter((leg) => !leg.isRounding);
  const missing = SIDES.filter((side) => !legs.some((leg) => leg.side === side));
  if (missing.length > 0) {
    return [
      `There is no ${missing.map((side) => SIDE_NAME[side]).join(' or ')} leg. A version needs at least one debit and one credit.`,
    ];
  }
  const problems: string[] = [];
  const nets: (-1 | 0 | 1)[] = [];
  for (const source of amountSourcesOf(legs)) {
    const drawn = legs.filter((leg) => leg.amountSource === source);
    for (const side of SIDES) {
      const own = drawn.filter((leg) => leg.side === side);
      const takesRest = own.some((leg) => leg.isResidual);
      const shares = sumAmounts(own.filter((leg) => !leg.isResidual).map((leg) => leg.percentage));
      const over = compareAmounts(shares, HUNDRED);
      if (over > 0) {
        problems.push(`The ${SIDE_NAME[side]} legs take more than 100% of ${source}.`);
      } else if (takesRest && over === 0) {
        problems.push(
          `The ${SIDE_NAME[side]} legs already take all of ${source}, so nothing is left for the leg that takes the rest.`,
        );
      } else if (own.length > 1 && !takesRest) {
        problems.push(
          `${source} is split over ${String(own.length)} ${SIDE_NAME[side]} legs. Let one of them take what is left, so that rounding can't lose a cent.`,
        );
      }
    }
    nets.push(compareAmounts(sideShare(drawn, 'DEBIT'), sideShare(drawn, 'CREDIT')));
  }
  if (problems.length > 0) return problems;
  const debit = nets.includes(1);
  const credit = nets.includes(-1);
  if (debit !== credit) {
    return [
      `The legs take more on the ${debit ? 'debit' : 'credit'} side than on the other, so debits and credits can never be equal.`,
    ];
  }
  return [];
}
