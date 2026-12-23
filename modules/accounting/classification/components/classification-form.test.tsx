import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import type { ClassificationField } from '../classification-rules';
import { ClassificationForm } from './classification-form';

const { classifyAccountAction } = vi.hoisted(() => ({
  classifyAccountAction: vi.fn<(previous: unknown, data: FormData) => Promise<ActionResult>>(),
}));
vi.mock('../classification-actions', () => ({ classifyAccountAction }));

const lineId = (n: number) => `0c1a0000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const field = (n: number): ClassificationField => ({
  scheme: 'RETURN_LINE',
  statementCode: `F${n}`,
  title: `Regulatory return F${n}`,
  hint: 'Optional.',
  options: [{ id: lineId(n), label: `A_${n} · Cash`, group: null }],
  value: lineId(n),
});
const EXPIRED = { scheme: 'RETURN_LINE', statementCode: 'OLD', lineId: lineId(99) };

const show = (fields: readonly ClassificationField[]) =>
  renderWithProviders(
    <ClassificationForm
      accountId="e4000000-0000-4000-8000-000000000004"
      fields={fields}
      opened={[EXPIRED]}
      cancelHref="/accounting/accounts"
    />,
  );
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save reporting lines' }));

beforeEach(() => {
  classifyAccountAction.mockReset();
  classifyAccountAction.mockResolvedValue({ ok: true });
});

describe('ClassificationForm', () => {
  it('saves an empty set when only lines that no longer apply are held', async () => {
    show([]);
    expect(screen.getByRole('alert')).toHaveTextContent('Saving removes');
    await save();
    const data = classifyAccountAction.mock.calls[0]?.[1];
    expect(data?.get('items')).toBe('[]');
    expect(data?.get('opened')).toBe(JSON.stringify([EXPIRED]));
  });

  it('says when too many lines are chosen, and sends nothing', async () => {
    show(Array.from({ length: 51 }, (_, index) => field(index + 1)));
    await save();
    expect(await screen.findByText(/at most 50 lines/)).toBeInTheDocument();
    expect(classifyAccountAction).not.toHaveBeenCalled();
  });

  it('shows what the action says about the chosen lines', async () => {
    classifyAccountAction.mockResolvedValue({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { items: 'An account can have at most 50 lines.' },
      code: 'validation_failed',
      requestId: null,
    });
    show([field(1)]);
    await save();
    expect(await screen.findByText('An account can have at most 50 lines.')).toBeInTheDocument();
  });
});
