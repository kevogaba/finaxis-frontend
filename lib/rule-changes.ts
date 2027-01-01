/** One rule of a product in words. */
export interface RuleItem {
  label: string;
  value: string;
}

export interface RuleChange {
  label: string;
  before: string;
  after: string;
}

/** What differs between the rules in force and those proposed, and what stays. A rule that only one of
 * them has shows a dash on the other side. */
export function compareItems(
  before: readonly RuleItem[],
  after: readonly RuleItem[],
): { changes: RuleChange[]; same: RuleItem[] } {
  const old = new Map(before.map(({ label, value }) => [label, value]));
  const now = new Set(after.map(({ label }) => label));
  return {
    changes: [
      ...after
        .filter(({ label, value }) => old.get(label) !== value)
        .map(({ label, value }) => ({ label, before: old.get(label) ?? '—', after: value })),
      ...before
        .filter(({ label }) => !now.has(label))
        .map(({ label, value }) => ({ label, before: value, after: '—' })),
    ],
    same: after.filter(({ label, value }) => old.get(label) === value),
  };
}
