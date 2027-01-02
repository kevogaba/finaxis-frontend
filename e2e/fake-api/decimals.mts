/** Exact arithmetic on non-negative decimal strings of at most 10 decimals, never a float: the
 * platform keeps amounts of 17 digits before the point, which `Number` rounds. */
const SCALE = 10;
const units = (value: string): bigint => {
  const [whole = '', fraction = ''] = value.split('.');
  return BigInt(`${whole}${fraction.padEnd(SCALE, '0')}`);
};

/** Below zero when `a` is the smaller, above zero when it is the larger. */
export const compareDecimals = (a: string, b: string): number => {
  const [left, right] = [units(a), units(b)];
  return left === right ? 0 : left < right ? -1 : 1;
};

/** The decimals it needs: trailing zeros are not precision (`LoanAmounts.fits`). */
export const decimalsOf = (value: string): number =>
  (value.split('.')[1] ?? '').replace(/0+$/, '').length;

/** The same amount with exactly `digits` decimals. It must need no more than that. */
export const withDecimals = (value: string, digits: number): string => {
  const [whole = '', fraction = ''] = value.split('.');
  const plain = BigInt(whole).toString();
  return digits === 0 ? plain : `${plain}.${fraction.slice(0, digits).padEnd(digits, '0')}`;
};
