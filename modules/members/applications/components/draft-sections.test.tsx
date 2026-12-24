import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { DraftSections } from './draft-sections';

const sections = [
  {
    id: 'personal' as const,
    label: 'Personal details',
    added: true,
    href: '/members/m/edit/personal',
  },
  { id: 'addresses' as const, label: 'Addresses', added: false, href: '/members/m/edit/addresses' },
];

describe('DraftSections', () => {
  it('says how far each section is, and lets its author into it', () => {
    renderWithProviders(<DraftSections sections={sections} editable />);
    const [personal, addresses] = screen.getAllByRole('listitem');
    if (!personal || !addresses) throw new Error('Expected two sections');
    expect(within(personal).getByText('Added')).toBeInTheDocument();
    expect(within(personal).getByRole('link', { name: 'Edit personal details' })).toHaveAttribute(
      'href',
      '/members/m/edit/personal',
    );
    expect(within(addresses).getByText('Not started')).toBeInTheDocument();
    expect(within(addresses).getByRole('link', { name: 'Add addresses' })).toBeInTheDocument();
  });

  it('shows everyone else the progress alone', () => {
    renderWithProviders(<DraftSections sections={sections} editable={false} />);
    expect(screen.getByText('Not started')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
