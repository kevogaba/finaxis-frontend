import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { DraftSections } from './draft-sections';

const sections = [
  {
    id: 'personal' as const,
    label: 'Personal details',
    state: 'added' as const,
    href: '/members/m/edit/personal',
  },
  {
    id: 'addresses' as const,
    label: 'Addresses',
    state: 'not-started' as const,
    href: '/members/m/edit/addresses',
  },
  {
    id: 'identity' as const,
    label: 'Identity and contacts',
    state: 'unknown' as const,
    href: '/members/m/edit/identity',
  },
];

describe('DraftSections', () => {
  it('says how far each section is, and lets its author into it', () => {
    renderWithProviders(<DraftSections sections={sections} editable />);
    const [personal, addresses, identity] = screen.getAllByRole('listitem');
    if (!personal || !addresses || !identity) throw new Error('Expected three sections');
    expect(within(personal).getByText('Added')).toBeInTheDocument();
    expect(within(personal).getByRole('link', { name: 'Edit personal details' })).toHaveAttribute(
      'href',
      '/members/m/edit/personal',
    );
    expect(within(addresses).getByText('Not started')).toBeInTheDocument();
    expect(within(addresses).getByRole('link', { name: 'Add addresses' })).toBeInTheDocument();
    expect(within(identity).getByText("Couldn't be checked")).toBeInTheDocument();
    expect(
      within(identity).getByRole('link', { name: 'Edit identity and contacts' }),
    ).toBeInTheDocument();
  });

  it('says which section an application can go without', () => {
    const nominees = { id: 'nominees', label: 'Nominees', href: '/x', optional: true } as const;
    renderWithProviders(
      <DraftSections sections={[{ ...nominees, state: 'not-started' }]} editable />,
    );
    expect(screen.getByText('Not started, optional')).toBeInTheDocument();
  });

  it('shows everyone else the progress alone', () => {
    renderWithProviders(<DraftSections sections={sections} editable={false} />);
    expect(screen.getByText('Not started')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
