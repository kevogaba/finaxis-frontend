import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { DEPOSITS_ANY_BRANCH_CODES } from './deposits-permissions';
import { familyInfo } from './families';

/** Deposits and savings navigation. */
export const depositsNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/deposits/accounts',
    label: 'Accounts',
    icon: AccountBalanceWalletOutlined,
    requiresAny: DEPOSITS_ANY_BRANCH_CODES,
    anyBranch: true,
  },
  {
    href: '/deposits/products',
    label: 'Products',
    icon: CategoryOutlined,
    requiresAny: [familyInfo('savings').productView, familyInfo('bosa').productView],
    tenantWide: true,
  },
];
