import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { familyInfo } from './families';

/** Deposits and savings navigation. */
export const depositsNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/deposits/products',
    label: 'Products',
    icon: CategoryOutlined,
    requiresAny: [familyInfo('savings').productView, familyInfo('bosa').productView],
    tenantWide: true,
  },
];
