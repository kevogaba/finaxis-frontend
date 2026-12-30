import TableChartOutlined from '@mui/icons-material/TableChartOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { SETTLEMENT_ACCOUNT_VIEW } from './payments-permissions';

/** Payments navigation. */
export const paymentsNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/payments/file-layouts',
    label: 'File layouts',
    icon: TableChartOutlined,
    requiresAny: [SETTLEMENT_ACCOUNT_VIEW],
    tenantWide: true,
  },
];
