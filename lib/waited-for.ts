const UNITS = [
  { minutes: 24 * 60, one: 'day', many: 'days' },
  { minutes: 60, one: 'hour', many: 'hours' },
  { minutes: 1, one: 'minute', many: 'minutes' },
] as const;

/** How long somebody has waited, in the largest unit that fits. */
export function waitedFor(since: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(since).getTime()) / 60_000);
  const unit = UNITS.find((each) => minutes >= each.minutes);
  if (unit === undefined) return 'Just now';
  const count = Math.floor(minutes / unit.minutes);
  return `${String(count)} ${count === 1 ? unit.one : unit.many}`;
}
