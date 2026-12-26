import type { Metadata } from 'next';
import { SettingsTab } from '@/modules/administration/settings/components/settings-tab';

export const metadata: Metadata = { title: 'Settings' };

export default function SettingsPage() {
  return <SettingsTab section="general" />;
}
