import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import PendingActionsOutlined from '@mui/icons-material/PendingActionsOutlined';
import HourglassEmptyOutlined from '@mui/icons-material/HourglassEmptyOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import PercentOutlined from '@mui/icons-material/PercentOutlined';
import LogoutOutlined from '@mui/icons-material/LogoutOutlined';
import OutputOutlined from '@mui/icons-material/OutputOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { DEPOSIT_APPROVAL_KINDS, DEPOSIT_APPROVALS_PATH } from './approvals/deposit-approval-rules';
import { DEPOSITS_ANY_BRANCH_CODES } from './deposits-permissions';
import { familyInfo } from './families';
import { INTEREST_PATH } from './interest/interest-rules';
import { REFUNDS_PATH } from './leaving/leaving-rules';
import { UNCLAIMED_PATH } from './unclaimed/unclaimed-rules';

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
    href: '/deposits/behind',
    label: 'Behind on deposits',
    icon: PendingActionsOutlined,
    requiresAny: [familyInfo('bosa').accountView],
    anyBranch: true,
  },
  {
    href: INTEREST_PATH,
    label: 'Yearly interest',
    icon: PercentOutlined,
    requiresAny: [familyInfo('bosa').accountView],
    tenantWide: true,
  },
  {
    href: UNCLAIMED_PATH,
    label: 'Unclaimed savings',
    icon: HourglassEmptyOutlined,
    requiresAny: [familyInfo('savings').accountView],
    anyBranch: true,
  },
  {
    href: REFUNDS_PATH,
    label: 'Refunds and offsets',
    icon: LogoutOutlined,
    requiresAny: DEPOSITS_ANY_BRANCH_CODES,
    anyBranch: true,
  },
  {
    href: DEPOSIT_APPROVALS_PATH,
    label: 'Approvals',
    icon: FactCheckOutlined,
    requiresAny: Object.values(DEPOSIT_APPROVAL_KINDS).map(({ code }) => code),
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
