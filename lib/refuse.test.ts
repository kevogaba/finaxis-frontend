import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { refuse } from './refuse';

describe('refuse', () => {
  const schema = z.object({
    amount: z.string().transform((value, context) => {
      if (value === 'good') return 1;
      return refuse(
        context,
        { message: 'Enter an amount.' },
        { path: ['minor'], message: 'Too many decimals.' },
      );
    }),
  });

  it('fails the parse with each problem, on its own path', () => {
    const { error } = schema.safeParse({ amount: 'bad' });
    expect(error?.issues.map(({ path, message }) => ({ path, message }))).toEqual([
      { path: ['amount'], message: 'Enter an amount.' },
      { path: ['amount', 'minor'], message: 'Too many decimals.' },
    ]);
  });

  it('leaves a good value and its type alone', () => {
    const { amount }: { amount: number } = schema.parse({ amount: 'good' });
    expect(amount).toBe(1);
  });
});
