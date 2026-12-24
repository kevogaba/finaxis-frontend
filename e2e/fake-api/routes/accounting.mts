import type { Route } from '../router.mts';
import { exchangeRateToleranceRoutes } from './exchange-rate-tolerances.mts';
import { balanceWatchThresholdRoutes } from './balance-watch-thresholds.mts';
import { classificationRoutes } from './classifications.mts';
import { exchangeRateRoutes } from './exchange-rates.mts';
import { accountMappingRoutes } from './account-mappings.mts';
import { appropriationRoutes } from './appropriations.mts';
import { chartTemplateRoutes } from './chart-templates.mts';
import { fiscalCalendarRoutes } from './fiscal-calendar.mts';
import { fxRevaluationRoutes } from './fx-revaluations.mts';
import { glAccountRoutes } from './gl-accounts.mts';
import { journalRoutes } from './journals.mts';
import { manualJournalRoutes } from './manual-journals.mts';
import { openingBalanceRoutes } from './opening-balances.mts';
import { postingRuleRoutes } from './posting-rules.mts';
import { reportRoutes } from './reports.mts';

/** The accounting routes (`/api/v1/accounting`, contract §A.9). Each later slice appends its own. */
export const accountingRoutes: readonly Route[] = [
  ...glAccountRoutes,
  ...chartTemplateRoutes,
  ...accountMappingRoutes,
  ...postingRuleRoutes,
  ...fiscalCalendarRoutes,
  ...manualJournalRoutes,
  ...journalRoutes,
  ...reportRoutes,
  ...openingBalanceRoutes,
  ...appropriationRoutes,
  ...exchangeRateRoutes,
  ...exchangeRateToleranceRoutes,
  ...balanceWatchThresholdRoutes,
  ...fxRevaluationRoutes,
  ...classificationRoutes,
];
