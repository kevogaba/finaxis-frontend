import { channelLabel, purposeLabel } from '../consent-rules';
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
      <ConsentForm
        memberId="m-1"
        standing={standing}
        wordings={{}}
        contextOrganisationId="org-1"
      />,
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

  it('offers the wording in use now, and keeps what somebody typed instead', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ConsentForm
        memberId="m-1"
        standing={[]}
        wordings={{ PROCESSING: '2026-09', MARKETING: '2026-03' }}
        contextOrganisationId="org-1"
      />,
    );
    const choose = async (option: string) => {
      await user.click(screen.getByRole('combobox', { name: /Asked about/ }));
      await user.click(screen.getByRole('option', { name: option }));
    };
    const wording = screen.getByRole('textbox', { name: /Version of the wording/ });
    await choose('Marketing messages');
    await waitFor(() => {
      expect(wording).toHaveValue('2026-03');
    });
    await choose(purposeLabel('PROCESSING'));
    await waitFor(() => {
      expect(wording).toHaveValue('2026-09');
    });
    await choose(purposeLabel('CREDIT_BUREAU'));
    await waitFor(() => {
      expect(wording).toHaveValue('');
    });
    await user.type(wording, '2025-01');
    await choose('Marketing messages');
    expect(wording).toHaveValue('2025-01');
  });

  // A wording left behind would record the answer under another purpose's text, for good.
  it('fills the wording again after the channel was changed and put back', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ConsentForm
        memberId="m-1"
        standing={[]}
        wordings={{ PROCESSING: '2026-09', MARKETING: '2026-03' }}
        contextOrganisationId="org-1"
      />,
    );
    const choose = async (field: RegExp, option: string) => {
      await user.click(screen.getByRole('combobox', { name: field }));
      await user.click(screen.getByRole('option', { name: option }));
    };
    await choose(/Asked about/, 'Marketing messages');
    await choose(/Channel/, 'Email');
    await choose(/Channel/, channelLabel(null));
    await choose(/Asked about/, purposeLabel('PROCESSING'));
    expect(screen.getByRole('textbox', { name: /Version of the wording/ })).toHaveValue('2026-09');
  });
});
