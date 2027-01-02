import { globSync, readFileSync } from 'node:fs';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, renderWithProviders, screen, waitFor } from '@/test/test-utils';
import {
  UnsavedChangesProvider,
  useUnsavedChanges,
  useUnsavedChangesGuard,
  useUnsavedForm,
} from './unsaved-changes';

const { router } = vi.hoisted(() => ({ router: { push: vi.fn(), replace: vi.fn() } }));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return { ...actual, useRouter: () => router };
});

const leave = vi.fn();

function Leave({ unloads }: { unloads?: boolean }) {
  const { guard } = useUnsavedChangesGuard();
  return (
    <button
      type="button"
      onClick={() => {
        guard(leave, { unloads });
      }}
    >
      Go
    </button>
  );
}

function Form() {
  const { register, control } = useForm({ defaultValues: { name: 'Teller' } });
  useUnsavedForm(control);
  return <input aria-label="Name" {...register('name')} />;
}

function Editor() {
  const [unsaved, setUnsaved] = useState(false);
  const [shown, setShown] = useState(true);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setUnsaved(true);
        }}
      >
        Edit
      </button>
      <button
        type="button"
        onClick={() => {
          setShown(false);
        }}
      >
        Unmount
      </button>
      {shown && <Held unsaved={unsaved} />}
    </>
  );
}
function Held({ unsaved }: { unsaved: boolean }) {
  useUnsavedChanges(unsaved);
  return null;
}

/** True when the browser would ask before unloading the page. */
const asksOnUnload = () => !fireEvent(window, new Event('beforeunload', { cancelable: true }));
const dialog = () => screen.queryByRole('alertdialog', { name: 'Leave without saving?' });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('UnsavedChangesProvider', () => {
  it('leaves at once while a form still has the values it started with', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <UnsavedChangesProvider>
        <Form />
        <Leave />
      </UnsavedChangesProvider>,
    );

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 's{Backspace}');
    await user.click(screen.getByRole('button', { name: 'Go' }));

    expect(leave).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
    expect(asksOnUnload()).toBe(false);
  });

  it('asks once a form is changed: staying keeps the page, leaving runs the action', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <UnsavedChangesProvider>
        <Form />
        <Leave />
      </UnsavedChangesProvider>,
    );
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 's');

    await user.click(screen.getByRole('button', { name: 'Go' }));
    expect(dialog()).toHaveAccessibleDescription(
      "What you entered on this page hasn't been saved. If you leave, it is lost.",
    );
    await user.click(screen.getByRole('button', { name: 'Stay on this page' }));
    await waitFor(() => {
      expect(dialog()).toBeNull();
    });
    expect(leave).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Go' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Go' }));
    await user.click(screen.getByRole('button', { name: 'Leave page' }));
    expect(leave).toHaveBeenCalledOnce();
  });

  it('stops asking once the editor is gone', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <UnsavedChangesProvider>
        <Editor />
      </UnsavedChangesProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(asksOnUnload()).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Unmount' }));
    expect(asksOnUnload()).toBe(false);
  });

  it('does not let the browser ask again after signing out was confirmed', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <UnsavedChangesProvider>
        <Editor />
        <Leave unloads />
      </UnsavedChangesProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Go' }));
    await user.click(screen.getByRole('button', { name: 'Leave page' }));

    expect(leave).toHaveBeenCalledOnce();
    expect(asksOnUnload()).toBe(false);
  });
});

/** These send nothing that is kept: they try a rule with sample figures, search, or say whose money it is. */
const NOTHING_TO_SAVE = [
  'modules/accounting/posting-rules/components/dry-run-form.tsx',
  'modules/accounting/posting-rules/components/preview-version-form.tsx',
  'modules/deposits/accounts/components/find-saver-form.tsx',
  'modules/lending/applications/components/find-borrower-form.tsx',
  'modules/lending/changes/components/choose-change-form.tsx',
  'modules/lending/policies/components/try-loan-form.tsx',
  'modules/lending/products/components/quote-form.tsx',
  'modules/members/find/components/find-member.tsx',
  'modules/payments/cash-out/components/find-payee-form.tsx',
  'modules/payments/cash-out/components/pay-cash-form.tsx',
  'modules/payments/cheques/components/start-cheque-form.tsx',
  'modules/payments/receipts/components/start-cash-form.tsx',
  'modules/payments/receipts/components/start-receiving-form.tsx',
  'modules/shares/accounts/components/find-payer-form.tsx',
];

it('every React Hook Form in the app holds its unsaved changes', () => {
  const forms = globSync('{app,modules}/**/*.tsx')
    .filter((file) => !file.endsWith('.test.tsx'))
    .map((file) => ({ file, source: readFileSync(file, 'utf8') }))
    .filter(({ source }) => /\buseForm[<(]/.test(source));
  expect(forms.length).toBeGreaterThan(20);
  const unheld = forms.filter(({ source }) => !source.includes('useUnsavedForm(control)'));
  expect(unheld.map(({ file }) => file).sort()).toEqual(NOTHING_TO_SAVE);
});
