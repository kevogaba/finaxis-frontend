import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import OutputOutlined from '@mui/icons-material/OutputOutlined';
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
    href: '/deposits/withdrawals',
    label: 'Withdrawals',
    icon: OutputOutlined,
    requiresAny: [familyInfo('savings').accountView],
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
