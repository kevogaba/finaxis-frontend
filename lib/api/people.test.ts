import { describe, expect, it } from 'vitest';
import { collectPeople } from './people';

const JANE = { id: 'u1', display_name: 'Jane Doe' };
const OTIENO = { id: 'u2', display_name: 'Otieno Example' };
const namesIn = (body: unknown) => {
  const names = new Map<string, string>();
  collectPeople(body, names);
  return Object.fromEntries(names);
};

describe('the people a record names', () => {
  it('are found on a record, on a page of them and within one', () => {
    expect(namesIn({ id: 'r1', people: [JANE] })).toEqual({ u1: 'Jane Doe' });
    expect(namesIn({ items: [{ people: [JANE] }, { people: [OTIENO] }], page: {} })).toEqual({
      u1: 'Jane Doe',
      u2: 'Otieno Example',
    });
    expect(namesIn({ batch: { people: [OTIENO] } })).toEqual({ u2: 'Otieno Example' });
  });

  it('are none on a write’s answer, or on something else of that name', () => {
    expect(namesIn({ people: null })).toEqual({});
    expect(namesIn({ people: 3 })).toEqual({});
    expect(namesIn({ people: ['Jane', { id: 'u1' }, null] })).toEqual({});
    expect(namesIn(null)).toEqual({});
  });
});
