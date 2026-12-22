import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { EMPTY_TENANT_DRAFT, type TenantDraftValues } from '../tenant-rules';
import { TenantPackField } from './tenant-pack-field';
import type { PackStatus } from './use-country-packs';

const NO_ACCESS = "You can't list regulatory packs, so none can be chosen here.";

/** The field under a real form, with buttons that set a server refusal and move focus to it. */
function Harness({ status }: { status: PackStatus }) {
  const { control, trigger, setError, setFocus } = useForm<TenantDraftValues>({
    defaultValues: { ...EMPTY_TENANT_DRAFT, regulatoryPackCode: 'KE-SASRA-NWDT' },
  });
  return (
    <>
      <TenantPackField
        control={control}
        trigger={trigger}
        status={status}
        blocked={null}
        retrying={false}
        onRetry={() => undefined}
      />
      <button
        type="button"
        onClick={() => {
          setError('regulatoryPackCode', { type: 'server', message: 'The pack changed.' });
        }}
      >
        Refuse pack
      </button>
      <button
        type="button"
        onClick={() => {
          setFocus('regulatoryPackCode');
        }}
      >
        Focus pack
      </button>
    </>
  );
}

describe('TenantPackField without pack access', () => {
  it('shows the stored pack read-only with the no-access text', () => {
    renderWithProviders(<Harness status={{ kind: 'no-access' }} />);

    const pack = screen.getByRole('textbox', { name: 'Regulatory pack' });
    expect(pack).toHaveValue('KE-SASRA-NWDT');
    expect(pack).toHaveAttribute('readonly');
    expect(screen.getByText(NO_ACCESS)).toBeInTheDocument();
  });

  it('shows a refusal on the pack in place of the no-access text, and marks the field invalid', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness status={{ kind: 'no-access' }} />);

    await user.click(screen.getByRole('button', { name: 'Refuse pack' }));

    const pack = screen.getByRole('textbox', { name: 'Regulatory pack' });
    expect(pack).toHaveAccessibleDescription('The pack changed.');
    expect(pack).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(NO_ACCESS)).toBeNull();
  });

  it('takes focus through the form, so a refused pack can be focused', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness status={{ kind: 'no-access' }} />);

    await user.click(screen.getByRole('button', { name: 'Focus pack' }));

    expect(screen.getByRole('textbox', { name: 'Regulatory pack' })).toHaveFocus();
  });
});
