import type { Route } from '../router.mts';
import { glAccountRoutes } from './gl-accounts.mts';

/** The accounting routes (`/api/v1/accounting`, contract §A.9). Each later slice appends its own. */
export const accountingRoutes: readonly Route[] = [...glAccountRoutes];
