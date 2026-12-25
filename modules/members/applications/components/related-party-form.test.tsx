import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { blankParty, type PartyFormValues } from '../related-parties-schema';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const { saveRelatedParties } = vi.hoisted(() => ({ saveRelatedParties: vi.fn<Action>() }));
vi.mock('../application-actions', () => ({ saveRelatedParties }));

const { RelatedPartyForm } = await import('./related-party-form');

const nominee = (over: Partial<PartyFormValues> = {}): PartyFormValues => ({
  ...blankParty('NOMINEE'),
  fullName: 'Otieno Sample',
  relationship: 'Spouse',
  contact: '+254700000102',
  share: '60',
  dateOfBirth: '1985-05-02',
  ...over,
});
const show = (parties: PartyFormValues[], index: number, part?: 'person' | 'share') =>
  renderWithProviders(
    <RelatedPartyForm
      draft={{ memberId: 'm-1', rowVersion: 4 }}
      defaults={{ parties }}
      index={index}
      part={part}
      today="2026-09-07"
      country="KE"
    />,
  );
const box = (name: RegExp) => screen.getByRole('textbox', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const fieldNames = () =>
  [...document.querySelectorAll('input[name]')].map((input) => input.getAttribute('name'));
const sentParties = (call = 0) => {
  const formData = saveRelatedParties.mock.calls[call]?.[1];
  return (JSON.parse(formData?.get('values') as string) as { parties: PartyFormValues[] }).parties;
};
const sentOwn = () => saveRelatedParties.mock.calls[0]?.[1].get('own');
const refused = (over: Partial<Extract<ActionResult, { ok: false }>> = {}) => ({
  ok: false as const,
  formError: 'It could not be saved.',
  fieldErrors: {},
  code: null,
  requestId: null,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe('RelatedPartyForm', () => {
  it('adds one next of kin beside everybody already recorded', async () => {
    saveRelatedParties.mockResolvedValue(refused());
    show([nominee(), blankParty('NEXT_OF_KIN')], 1);
    // Only a nominee has a share, and nobody else's fields are here.
    expect(screen.queryByRole('textbox', { name: /Share/ })).not.toBeInTheDocument();
    expect(box(/Full name/)).toHaveValue('');
    await press('Add next of kin');
    expect(await screen.findByText(/^Check the highlighted fields/)).toHaveTextContent(
      'Check the highlighted fields: Full name, Relationship.',
    );
    expect(box(/Full name/)).toHaveFocus();
    await userEvent.type(box(/Full name/), 'Achieng Sample');
    await userEvent.type(box(/Relationship/), 'Sister');
    await press('Add next of kin');
    await waitFor(() => {
      expect(saveRelatedParties).toHaveBeenCalledOnce();
    });
    expect(sentOwn()).toBe('1');
    expect(sentParties()).toEqual([
      nominee(),
      { ...blankParty('NEXT_OF_KIN'), fullName: 'Achieng Sample', relationship: 'Sister' },
    ]);
  });

  it('adds a nominee in two steps, never more than eight fields in one', async () => {
    saveRelatedParties.mockResolvedValue(refused());
    show([nominee(), blankParty('NOMINEE')], 1);
    expect(screen.getByRole('heading', { name: 'The nominee' })).toBeInTheDocument();
    await userEvent.type(box(/Full name/), 'Adhiambo Sample');
    await userEvent.type(box(/Relationship/), 'Daughter');
    fireEvent.change(screen.getByLabelText(/Date of birth/), { target: { value: '2015-09-09' } });
    await userEvent.click(screen.getByRole('combobox', { name: /Identification document/ }));
    await userEvent.click(screen.getByRole('option', { name: 'Birth certificate' }));
    await userEvent.type(box(/Identification number/), '123456');
    expect(fieldNames().length).toBeLessThanOrEqual(8);
    await press('Continue');
    expect(await screen.findByText(/^Check the highlighted fields/)).toHaveTextContent(
      "Check the highlighted fields: Guardian's name, Guardian's contact.",
    );
    await userEvent.type(box(/Guardian's name/), 'Otieno Sample');
    await userEvent.type(box(/Guardian's contact/), '0700 000 102');
    await press('Continue');
    expect(await screen.findByRole('heading', { name: 'Share and contact' })).toHaveFocus();
    expect(box(/Share/)).toHaveAccessibleDescription(/The other nominees have 60\.00%\.$/);
    await userEvent.type(box(/Share/), '40.01');
    await userEvent.type(box(/^Contact/), '0700 000 103');
    await press('Add nominee');
    await waitFor(() => {
      expect(box(/Share/)).toHaveAccessibleDescription(/^The shares come to 100\.01%\./);
    });
    await userEvent.clear(box(/Share/));
    await userEvent.type(box(/Share/), '40');
    await press('Add nominee');
    await waitFor(() => {
      expect(saveRelatedParties).toHaveBeenCalledOnce();
    });
    expect(sentParties()[1]).toMatchObject({
      share: '40',
      contact: '+254700000103',
      guardianName: 'Otieno Sample',
      guardianContact: '+254700000102',
    });
  });

  it('returns to the guardian when the platform finds a child this page did not', async () => {
    saveRelatedParties.mockResolvedValue(
      refused({
        formError: 'A nominee is under 18.',
        code: 'member.guardian_required',
        fieldErrors: { 'parties.0.guardianName': "Enter the guardian's name." },
      }),
    );
    show([{ ...nominee(), fullName: 'Adhiambo Sample', dateOfBirth: '2008-09-07' }], 0);
    expect(screen.queryByRole('textbox', { name: /Guardian/ })).not.toBeInTheDocument();
    await press('Continue');
    await press('Add nominee');
    await waitFor(() => {
      expect(box(/Guardian's name/)).toHaveFocus();
    });
    expect(screen.getByRole('alert')).toHaveTextContent('A nominee is under 18.');
  });

  it('leaves the guardian alone when somebody else needs one', async () => {
    saveRelatedParties.mockResolvedValue(
      refused({ formError: 'Otieno Sample is under 18 now.', code: 'member.guardian_required' }),
    );
    show([{ ...nominee(), dateOfBirth: '1990-09-07' }], 0, 'share');
    await press('Save changes');
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveFocus();
    });
    expect(screen.queryByRole('textbox', { name: /Guardian/ })).not.toBeInTheDocument();
  });

  it('leads to who is recorded when the person it opened on has changed', async () => {
    saveRelatedParties.mockResolvedValue(refused({ code: 'member.stale' }));
    show([nominee()], 0, 'share');
    await press('Save changes');
    // Every change gives the person a new id, so this page's own address may be gone.
    expect(await screen.findByRole('link', { name: 'See who is recorded' })).toHaveAttribute(
      'href',
      '/members/m-1/related-parties',
    );
  });

  it('edits a stored nominee one part at a time', async () => {
    saveRelatedParties.mockResolvedValue(refused());
    const { unmount } = show([nominee()], 0, 'person');
    expect(screen.queryByRole('textbox', { name: /Share/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    unmount();
    show([nominee()], 0, 'share');
    expect(fieldNames()).toEqual(['parties.0.share', 'parties.0.contact']);
    await userEvent.clear(box(/Share/));
    await userEvent.type(box(/Share/), '100');
    await press('Save changes');
    await waitFor(() => {
      expect(saveRelatedParties).toHaveBeenCalledOnce();
    });
    expect(sentParties()).toEqual([nominee({ share: '100' })]);
  });

  it('keeps the guardian on the page once asked for, whatever is typed after', async () => {
    show([nominee({ dateOfBirth: '2015-09-09' })], 0, 'person');
    await userEvent.type(box(/Guardian's name/), 'A');
    fireEvent.change(screen.getByLabelText(/Date of birth/), { target: { value: '1985-09-09' } });
    await userEvent.clear(box(/Guardian's name/));
    expect(box(/Guardian's name/)).toHaveFocus();
    expect(box(/Guardian's name/)).not.toBeRequired();
  });

  it('drops an error that a change to another field has mended', async () => {
    show([nominee({ dateOfBirth: '2015-09-09' })], 0, 'person');
    await press('Save changes');
    const summary = () => screen.queryByText(/^Check the highlighted fields/);
    await waitFor(() => {
      expect(summary()).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/Date of birth/), { target: { value: '1985-09-09' } });
    await waitFor(() => {
      expect(summary()).not.toBeInTheDocument();
    });
  });

  it('refuses a date typed halfway before the next step', async () => {
    show([nominee({ dateOfBirth: '1985-05-02' })], 0);
    const birth = screen.getByLabelText(/Date of birth/);
    Object.defineProperty(birth, 'validity', { value: { badInput: true } });
    await press('Continue');
    expect(birth).toHaveAccessibleDescription('Enter the whole date, or clear it.');
    expect(screen.getByRole('heading', { name: 'The nominee' })).toBeInTheDocument();
  });

  it('saves one part of a nominee whose other part has a contact that is refused now', async () => {
    saveRelatedParties.mockResolvedValue(refused());
    show([nominee({ contact: '0700 000 10' })], 0, 'person');
    await userEvent.type(box(/Full name/), ' Junior');
    await press('Save changes');
    await waitFor(() => {
      expect(saveRelatedParties).toHaveBeenCalledOnce();
    });
    expect(sentParties()[0]).toMatchObject({
      fullName: 'Otieno Sample Junior',
      contact: '0700 000 10',
    });
    expect(saveRelatedParties.mock.calls[0]?.[1].get('part')).toBe('person');
  });
});
