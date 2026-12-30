import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { fileLayoutSchema, type FileLayout } from '../file-layout-contract';
import { layoutItems } from '../file-layout-rules';
import { FileLayoutColumns } from './file-layout-columns';
import { FileLayoutTable } from './file-layout-table';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { retire } = vi.hoisted(() => ({ retire: vi.fn<Act>() }));
vi.mock('../file-layout-actions', () => ({ retireFileLayout: retire }));
const { RetireLayoutAction } = await import('./retire-layout-action');

const ID = '5e000000-0000-4000-8000-000000000001';
const layoutWith = (layout: object | null): FileLayout =>
  fileLayoutSchema.parse({
    id: ID,
    code: 'BANK',
    name: 'Sample Bank',
    kind: 'STATEMENT',
    format: layout === null ? 'MT940' : 'CSV',
    layout,
    status: 'ACTIVE',
    created_at: '2026-06-01T08:00:00Z',
    row_version: 0,
  });
const CSV = {
  columns: [
    { meaning: 'BOOKED_DATE', header: null, position: 1, text: null },
    { meaning: 'FIXED_TEXT', header: 'Type', position: null, text: 'EFT' },
    { meaning: 'AMOUNT', header: null, position: null, text: null },
  ],
  delimiter: 'TAB',
  encoding: 'UTF_8',
  has_header: false,
  skip_lines: 2,
  footer_lines: 0,
  date_format: 'dd/MM/yyyy',
  decimal_separator: '.',
  group_separator: null,
  direction: 'CODE',
  in_codes: ['C', 'CR'],
  out_codes: ['D'],
  accepted_statuses: ['Done'],
};

describe('a file layout', () => {
  it('is listed by its name, with what it is for', () => {
    renderWithProviders(<FileLayoutTable layouts={[layoutWith(null)]} />);
    const row = screen.getAllByRole('row')[1];
    expect(row && within(row).getByRole('link', { name: 'Sample Bank' })).toHaveAttribute(
      'href',
      `/payments/file-layouts/${ID}`,
    );
    expect(row).toHaveTextContent('Statements');
    expect(row).toHaveTextContent('MT940');
  });

  it('names each column by its heading or its place', () => {
    renderWithProviders(<FileLayoutColumns columns={layoutWith(CSV).layout?.columns ?? []} />);
    expect(screen.getByRole('row', { name: 'Column 1 Date booked' })).toBeInTheDocument();
    expect(
      screen.getByRole('row', { name: 'Type The same text on every line: EFT' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Column 3 Amount' })).toBeInTheDocument();
  });

  it('says how it is written, without what a file we write doesn’t have', () => {
    const layout = layoutWith(CSV).layout;
    if (!layout) throw new Error('a CSV has a layout');
    const read = Object.fromEntries(
      layoutItems('STATEMENT', layout).map(({ label, value }) => [label, value]),
    );
    expect(read).toMatchObject({
      'Columns separated by': 'Tabs',
      'Dates written as': '28/12/2026',
      'Thousands mark': 'None',
      'Money in is marked': 'C, CR',
      'Only lines with the status': 'Done',
    });
    const written = layoutItems('PAYOUT_BATCH', {
      ...layout,
      dateFormat: null,
      direction: null,
      acceptedStatuses: [],
    });
    expect(written.map(({ label }) => label)).toEqual([
      'Columns separated by',
      'Characters',
      'Line of headings',
      'Decimal mark',
    ]);
  });

  it('is retired after a confirmation', async () => {
    retire.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithProviders(
      <RetireLayoutAction layoutId={ID} name="Sample Bank" contextOrganisationId="org" />,
    );
    await user.click(screen.getByRole('button', { name: 'Retire' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Retire this layout?' });
    await user.click(within(dialog).getByRole('button', { name: 'Retire' }));
    expect(await screen.findByText('Layout retired')).toBeInTheDocument();
    expect(retire.mock.calls[0]?.[1].get('layoutId')).toBe(ID);
  });
});
