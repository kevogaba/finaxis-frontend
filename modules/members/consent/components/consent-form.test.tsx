import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { ConsentStanding } from '../consent-rules';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { recordConsent } = vi.hoisted(() => ({ recordConsent: vi.fn<Save>() }));
vi.mock('../consent-actions', () => ({ recordConsent }));

const { ConsentForm } = await import('./consent-form');

const standing = [
  { purpose: 'MARKETING', channel: 'SMS', entry: { granted: true } },
  { purpose: 'MARKETING', channel: 'EMAIL', entry: null },
] as unknown as ConsentStanding[];

beforeEach(() => {
  vi.clearAllMocks();
  recordConsent.mockResolvedValue({
    ok: false,
    formError: 'No.',
    fieldErrors: {},
    code: 'conflict',
    requestId: null,
  });
});

describe('ConsentForm', () => {
  it('asks for a channel for marketing, and says what a no ends', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ConsentForm memberId="m-1" standing={standing} contextOrganisationId="org-1" />,
    );
    const choose = async (field: RegExp, option: string) => {
      await user.click(screen.getByRole('combobox', { name: field }));
      await user.click(screen.getByRole('option', { name: option }));
    };
    await user.click(screen.getByRole('button', { name: 'Record answer' }));
    expect(
      await screen.findByText(
        'Check the highlighted fields: Asked about, Answer, How they answered, Version of the wording.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Channel/ })).not.toBeInTheDocument();

    await choose(/Asked about/, 'Marketing messages');
    await choose(/Answer/, 'They refused, or withdrew it');
    expect(screen.getByRole('note')).toHaveTextContent(/also opens a data request/);
    await choose(/Channel/, 'Email');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    await choose(/How they answered/, 'In person');
    await user.type(screen.getByRole('textbox', { name: /Version of the wording/ }), '2026-01');
    await user.click(screen.getByRole('button', { name: 'Record answer' }));
    await waitFor(() => {
      expect(recordConsent).toHaveBeenCalledOnce();
    });
    const sent = recordConsent.mock.calls[0]?.[1];
    expect(sent?.get('memberId')).toBe('m-1');
    expect(JSON.parse(sent?.get('values') as string)).toEqual({
      purpose: 'MARKETING',
      channel: 'EMAIL',
      answer: 'NO',
      method: 'IN_PERSON',
      wording: '2026-01',
    });
  });
});
