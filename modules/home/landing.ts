import type { HomeModule } from './tenant-modules';

export const HOME_PATH = '/home';
/** Decides where a person lands after signing in or switching organisation. `HOME_PATH` always shows Home. */
export const START_PATH = '/start';

/** Someone with a single module goes straight into it; platform administration counts as one. */
export function landingPath(
  modules: readonly Pick<HomeModule, 'href'>[],
  platformAccess: boolean,
): string {
  const [only, ...others] = modules;
  return only && others.length === 0 && !platformAccess ? only.href : HOME_PATH;
}
