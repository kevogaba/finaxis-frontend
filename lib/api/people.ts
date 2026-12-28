import { cache } from 'react';

/**
 * The names the platform gives beside the ids of a record it serves (`people: [{id, display_name}]`),
 * whoever the record is shown to: a reader without `user.view` can't look a name up. `apiGet` keeps
 * them for the request, and `resolveUserNames` asks here before it reads a user.
 */
export const knownPeople = cache(() => new Map<string, string>());

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Adds everybody named under a `people` key, however deep, to `names`. */
export function collectPeople(body: unknown, names: Map<string, string>): void {
  if (!isRecord(body)) return;
  if (!Array.isArray(body) && Array.isArray(body.people)) {
    for (const person of body.people as unknown[]) {
      if (!isRecord(person)) continue;
      const { id, display_name: name } = person;
      if (typeof id === 'string' && typeof name === 'string') names.set(id, name);
    }
  }
  for (const value of Object.values(body)) collectPeople(value, names);
}
