import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { BindingRequestForm } from './binding-request-form';

const TENANT = '22222222-2222-4222-8222-222222222222';
const PACKS = [{ value: 'KE-SASRA-NWDT', label: 'Kenya NWDT (KE-SASRA-NWDT)' }];
const CANCEL = `/platform-admin/tenants/${TENANT}/regulatory-pack`;

describe('BindingRequestForm', () => {
  it('asks for a start date only once the institution is bound', () => {
    const { unmount } = renderWithProviders(
      <BindingRequestForm
        tenantId={TENANT}
        packs={PACKS}
        packsNote={null}
        bound={false}
        cancelHref={CANCEL}
      />,
    );
    expect(screen.queryByLabelText(/Takes effect from/)).not.toBeInTheDocument();
    expect(screen.getByText(/takes effect on its business date/)).toBeInTheDocument();
    unmount();

    renderWithProviders(
      <BindingRequestForm
        tenantId={TENANT}
        packs={PACKS}
        packsNote={null}
        bound
        cancelHref={CANCEL}
      />,
    );
    expect(screen.getByLabelText(/Takes effect from/)).toBeInTheDocument();
  });

  it('names the missing start date on its field and does not send', async () => {
    const action = vi.fn();
    renderWithProviders(
      <BindingRequestForm
        tenantId={TENANT}
        packs={PACKS}
        packsNote={null}
        bound
        cancelHref={CANCEL}
        action={action}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Request pack' }));

    expect(await screen.findByText('Choose the date the change takes effect.')).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it('shows a refused start date once, on its field, and no second summary', async () => {
    const message = "The start must fall after the institution's business date.";
    const action = vi.fn().mockResolvedValue({
      ok: false,
      formError: message,
      fieldErrors: { effectiveFrom: message },
      code: 'regulatory.binding_effective_from_not_future',
      requestId: null,
    });
    renderWithProviders(
      <BindingRequestForm
        tenantId={TENANT}
        packs={PACKS}
        packsNote={null}
        bound
        cancelHref={CANCEL}
        action={action}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: /Regulatory pack/ }));
    await user.click(screen.getByRole('option', { name: 'Kenya NWDT (KE-SASRA-NWDT)' }));
    fireEvent.change(screen.getByLabelText(/Takes effect from/), {
      target: { value: '2027-03-01' },
    });
    await user.click(screen.getByRole('button', { name: 'Request pack' }));

    expect(await screen.findAllByText(message)).toHaveLength(1);
    expect(screen.queryByText('Check the highlighted fields.')).not.toBeInTheDocument();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('shows an unnamed failure in the alert, with its reference', async () => {
    const action = vi.fn().mockResolvedValue({
      ok: false,
      formError: 'Something went wrong.',
      fieldErrors: {},
      code: 'internal',
      requestId: 'req-1',
    });
    renderWithProviders(
      <BindingRequestForm
        tenantId={TENANT}
        packs={PACKS}
        packsNote={null}
        bound={false}
        cancelHref={CANCEL}
        action={action}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: /Regulatory pack/ }));
    await user.click(screen.getByRole('option', { name: 'Kenya NWDT (KE-SASRA-NWDT)' }));
    await user.click(screen.getByRole('button', { name: 'Request pack' }));

    expect(await screen.findByText(/Something went wrong\. Reference: req-1/)).toBeInTheDocument();
  });
});
