import { actorRef, requireContext } from './access.mts';
import { sendJson } from './http.mts';
import type { RouteContext } from './router.mts';

/** `proposed_by` and its kind, and the actor of a transition. */
const namesSomebody = (key: string) =>
  (key.endsWith('_by') && key !== 'blocked_by') || key === 'actor_id';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Every id under a key that names who did something, however deep. */
function personIds(value: unknown): string[] {
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, each]) => {
    if (key === 'maker_ids') return each as string[];
    return namesSomebody(key) && typeof each === 'string' ? [each] : personIds(each);
  });
}

/**
 * Answers a read as the platform does: each record that names staff by id carries `people`, their
 * names (`NamesPeople`), whoever reads it. Somebody outside the organisation is left out. A write's
 * answer has none.
 */
export function sendNamed(context: RouteContext, body: unknown): void {
  const access = requireContext(context);
  const named = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(named);
    if (!isRecord(value)) return value;
    if (!Object.keys(value).some(namesSomebody)) {
      return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, named(each)]));
    }
    const ids = [...new Set(personIds(value))];
    const people = ids
      .map((id) => actorRef(access, access.organisation.id, id))
      .filter((person) => person !== null);
    return { ...value, people };
  };
  sendJson(context.res, 200, named(body));
}
