import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import PersonSearchOutlined from '@mui/icons-material/PersonSearchOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/workspace-navigation';
import { MEMBERS_ANY_BRANCH_CODES } from './members-permissions';

/** Members navigation. The Register is the workspace's landing page: there is no overview. */
export const membersNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/members',
    label: 'Register',
    icon: GroupsOutlined,
    requiresAny: MEMBERS_ANY_BRANCH_CODES,
    anyBranch: true,
    // A member's record: `/members/<uuid>` and its tabs.
    ownPages: /^\/members\/[0-9a-f]{8}-[0-9a-f-]{27}(\/|$)/i,
  },
  {
    href: '/members/applications',
    label: 'Applications',
    icon: AssignmentOutlined,
    requiresAny: MEMBERS_ANY_BRANCH_CODES,
    anyBranch: true,
  },
  {
    href: '/members/find',
    label: 'Find a member',
    icon: PersonSearchOutlined,
    requiresAny: MEMBERS_ANY_BRANCH_CODES,
    anyBranch: true,
  },
];
