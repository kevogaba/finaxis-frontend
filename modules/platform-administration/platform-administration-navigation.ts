import AssignmentLateOutlined from '@mui/icons-material/AssignmentLateOutlined';
import DomainOutlined from '@mui/icons-material/DomainOutlined';
import EventOutlined from '@mui/icons-material/EventOutlined';
import GavelOutlined from '@mui/icons-material/GavelOutlined';
import HomeOutlined from '@mui/icons-material/HomeOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import ManageAccountsOutlined from '@mui/icons-material/ManageAccountsOutlined';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import VpnKeyOutlined from '@mui/icons-material/VpnKeyOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';

export const platformAdministrationNavigationItems: readonly WorkspaceNavigationItem[] = [
  { href: '/platform-admin', label: 'Overview', icon: HomeOutlined },
  {
    href: '/platform-admin/tenants',
    label: 'SACCO institutions',
    icon: DomainOutlined,
    requiresAny: ['tenant.view'],
  },
  {
    href: '/platform-admin/users',
    label: 'Users',
    icon: ManageAccountsOutlined,
    requiresAny: ['user.view'],
  },
  {
    href: '/platform-admin/audit',
    label: 'Audit',
    icon: Inventory2Outlined,
    requiresAny: ['audit.view'],
  },
  {
    href: '/platform-admin/market-holidays',
    label: 'Market holidays',
    icon: EventOutlined,
    requiresAny: ['business_calendar.view'],
  },
  {
    href: '/platform-admin/regulatory-packs',
    label: 'Regulatory packs',
    icon: GavelOutlined,
    requiresAny: ['regulatory_pack.view'],
  },
  {
    href: '/platform-admin/message-templates',
    label: 'Message templates',
    icon: SmsOutlined,
    requiresAny: ['notification_template.view'],
  },
  {
    href: '/platform-admin/encryption-keys',
    label: 'Encryption keys',
    icon: VpnKeyOutlined,
    requiresAny: ['tenant_data_key.rotate'],
  },
  {
    href: '/platform-admin/failed-jobs',
    label: 'Failed jobs',
    icon: AssignmentLateOutlined,
    requiresAny: ['background_job.view'],
  },
];
