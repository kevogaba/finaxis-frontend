import type { Metadata } from 'next';
import { SettingsTab } from '@/modules/administration/settings/components/settings-tab';

export const metadata: Metadata = { title: 'Member settings' };

export default function MemberSettingsPage() {
  return <SettingsTab section="members" />;
}
