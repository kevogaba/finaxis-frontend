import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const { saveDefaultTemplate, saveMessageTemplate } = vi.hoisted(() => ({
  saveDefaultTemplate: vi.fn<Action>(),
  saveMessageTemplate: vi.fn<Action>(),
}));
vi.mock('../message-template-actions', () => ({ saveDefaultTemplate, saveMessageTemplate }));

const { MessageTemplateForm } = await import('./message-template-form');

const show = (channel: 'SMS' | 'EMAIL', ownVersion: number | null = null, set?: 'defaults') =>
  renderWithProviders(
    <MessageTemplateForm
      set={set}
      message={{ eventCode: 'member.admitted', channel, language: 'en' }}
      defaults={{ subject: 'Welcome', body: 'Welcome, {member_name}.', active: true }}
      ownVersion={ownVersion}
      placeholders={['member_name', 'society_name', 'member_number', 'share_balance']}
      requiredPlaceholders={[]}
    />,
  );
const text = () => screen.getByRole('textbox', { name: /Message/ });
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save wording' }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('MessageTemplateForm', () => {
  it('lists the message’s placeholders, and counts its text', async () => {
    show('SMS');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '{member_name}: the person’s name',
      '{society_name}: the institution’s name',
      '{member_number}: the member number',
      '{share_balance}',
    ]);
    expect(screen.queryByRole('textbox', { name: /Subject/ })).not.toBeInTheDocument();
    await userEvent.type(text(), '!');
    expect(text()).toHaveAccessibleDescription(/^24 of 480 characters/);
  });

  it('saves a platform default, which can’t be switched off', async () => {
    saveDefaultTemplate.mockResolvedValue({ ok: true });
    show('SMS', 3, 'defaults');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/platform-admin/message-templates/member-admitted/SMS/en',
    );
    await save();
    await waitFor(() => {
      expect(saveDefaultTemplate).toHaveBeenCalledOnce();
    });
    expect(saveDefaultTemplate.mock.calls[0]?.[1].get('ownVersion')).toBe('3');
    expect(saveMessageTemplate).not.toHaveBeenCalled();
  });

  it('stops at a placeholder the message can’t fill', async () => {
    show('EMAIL');
    await userEvent.type(text(), ' {{code}');
    await save();
    expect(await screen.findByText('Check the highlighted fields: Message.')).toBeInTheDocument();
    expect(text()).toHaveAccessibleDescription('{code} can’t be used in this message.');
    expect(saveMessageTemplate).not.toHaveBeenCalled();
  });

  it('sends the version it opened on, and offers a reload when that has moved', async () => {
    saveMessageTemplate.mockResolvedValue({
      ok: false,
      formError: 'This wording changed.',
      fieldErrors: {},
      code: 'notification.template_stale',
      requestId: null,
    });
    show('EMAIL', 3);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Send this wording' }));
    await save();
    expect(await screen.findByRole('link', { name: 'Reload without saving' })).toHaveAttribute(
      'href',
      '/admin/message-templates/member-admitted/EMAIL/en/edit',
    );
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveFocus();
    });
    const formData = saveMessageTemplate.mock.calls[0]?.[1];
    expect(Object.fromEntries(formData ?? [])).toMatchObject({
      eventCode: 'member.admitted',
      channel: 'EMAIL',
      language: 'en',
      ownVersion: '3',
      subject: 'Welcome',
      body: 'Welcome, {member_name}.',
      active: 'false',
    });
  });
});
