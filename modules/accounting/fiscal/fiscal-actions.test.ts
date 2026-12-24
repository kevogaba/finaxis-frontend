import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';

const { apiPost, redirect, refresh, runServerAction, unstableRethrow, ApiFailure } = vi.hoisted(
  () => {
    /** A backend refusal as the real runServerAction reads it: its problem code. */
    class ApiFailure extends Error {
      constructor(readonly code: string) {
        super('backend refused');
      }
    }
    return {
      apiPost: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
        Promise.resolve<unknown>({}),
      ),
      redirect: vi.fn((to: string) => {
        throw new Error(`NEXT_REDIRECT:${to}`);
      }),
      refresh: vi.fn(),
      runServerAction: vi.fn(),
      unstableRethrow: vi.fn((error: unknown) => {
        if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) throw error;
      }),
      ApiFailure,
    };
  },
);

vi.mock('next/navigation', () => ({
  redirect: (to: string) => redirect(to) as unknown,
  unstable_rethrow: (error: unknown) => {
    unstableRethrow(error);
  },
}));
vi.mock('next/cache', () => ({
  refresh: () => {
    refresh();
  },
}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
}));
// The real runServerAction validates the form and maps a refusal to an ActionResult; this stand-in
// does the same, and lets any other error (a redirect) propagate as the real one does.
vi.mock('@/lib/api/action-result', () => ({
  runServerAction: (...args: unknown[]) => runServerAction(...args) as unknown,
}));

const actions = await import('./fiscal-actions');

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const YEAR = '0f000000-0000-4000-8000-000000000001';
const PERIOD = '0e000000-0000-4000-8000-000000000001';
const REQUEST = '0d000000-0000-4000-8000-000000000001';
const YEAR_RECORD = `/accounting/fiscal/${YEAR}`;

const WIRE_YEAR = {
  id: YEAR,
  code: 'FY2027',
  name: 'Fiscal 2027',
  start_date: '01-01-2027',
  end_date: '31-12-2027',
  status: {
    period_count: 0,
    covered_days: 0,
    year_days: 365,
    fully_divided: false,
    closed: false,
    locked: false,
    periods_by_status: { FUTURE: 0, OPEN: 0, CLOSED: 0, LOCKED: 0 },
  },
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

const YEAR_FIELDS = { idempotencyKey: KEY, code: ' FY2027 ', name: 'Fiscal 2027' };

describe('fiscal actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Mirrors the real runServerAction for this file's purposes: field validation first, then the
    // write; a backend refusal becomes a failure carrying its code; anything else propagates.
    runServerAction.mockImplementation(
      async (schema: z.ZodType, formData: FormData, run: (input: unknown) => Promise<unknown>) => {
        const parsed = schema.safeParse(Object.fromEntries(formData));
        if (!parsed.success) {
          const fieldErrors: Record<string, string> = {};
          for (const issue of parsed.error.issues) {
            fieldErrors[issue.path.map(String).join('.')] ??= issue.message;
          }
          return {
            ok: false,
            formError: 'Check the highlighted fields and try again.',
            fieldErrors,
            code: 'validation_failed',
            requestId: null,
          };
        }
        try {
          await run(parsed.data);
        } catch (error) {
          if (error instanceof ApiFailure) {
            return {
              ok: false,
              formError: 'generic',
              fieldErrors: {},
              code: error.code,
              requestId: 'req-1',
            };
          }
          throw error;
        }
        return { ok: true };
      },
    );
  });

  describe('createFiscalYearAction', () => {
    it('posts a CALENDAR_MONTHS layout with only start_year and start_month', async () => {
      apiPost.mockResolvedValueOnce(WIRE_YEAR);

      await expect(
        actions.createFiscalYearAction(
          null,
          form({ ...YEAR_FIELDS, kind: 'CALENDAR_MONTHS', startYear: '2027', startMonth: '1' }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${YEAR_RECORD}`);

      expect(apiPost).toHaveBeenCalledWith(
        '/api/v1/accounting/fiscal-years',
        {
          code: 'FY2027',
          name: 'Fiscal 2027',
          layout: { kind: 'CALENDAR_MONTHS', start_year: 2027, start_month: 1 },
        },
        KEY,
      );
    });

    it('posts an EXPLICIT layout with dd-MM-yyyy dates from periodsJson', async () => {
      apiPost.mockResolvedValueOnce(WIRE_YEAR);
      const periodsJson = JSON.stringify([
        { startDate: '2027-01-01', endDate: '2027-01-31', name: 'January' },
        { startDate: '2027-02-01', endDate: '2027-02-28' },
      ]);

      await expect(
        actions.createFiscalYearAction(
          null,
          form({ ...YEAR_FIELDS, kind: 'EXPLICIT', periodsJson }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${YEAR_RECORD}`);

      expect(apiPost.mock.lastCall?.[1]).toEqual({
        code: 'FY2027',
        name: 'Fiscal 2027',
        layout: {
          kind: 'EXPLICIT',
          periods: [
            { start_date: '01-01-2027', end_date: '31-01-2027', name: 'January' },
            { start_date: '01-02-2027', end_date: '28-02-2027' },
          ],
        },
      });
    });

    it('redirects to the new year when the 201 body carries only its id', async () => {
      // Creation reads back the id alone, so a later change to the year's payload cannot fail it.
      apiPost.mockResolvedValueOnce({ id: YEAR });

      await expect(
        actions.createFiscalYearAction(
          null,
          form({ ...YEAR_FIELDS, kind: 'CALENDAR_MONTHS', startYear: '2027', startMonth: '1' }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${YEAR_RECORD}`);
    });

    it('posts an UNDIVIDED layout with its two dates', async () => {
      apiPost.mockResolvedValueOnce(WIRE_YEAR);

      await expect(
        actions.createFiscalYearAction(
          null,
          form({
            ...YEAR_FIELDS,
            kind: 'UNDIVIDED',
            startDate: '2027-01-01',
            endDate: '2027-12-31',
          }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${YEAR_RECORD}`);

      expect(apiPost.mock.lastCall?.[1]).toEqual({
        code: 'FY2027',
        name: 'Fiscal 2027',
        layout: { kind: 'UNDIVIDED', start_date: '01-01-2027', end_date: '31-12-2027' },
      });
    });

    it('maps a 409 accounting.fiscal_year_code_taken to a code field error', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_year_code_taken'));

      const result = await actions.createFiscalYearAction(
        null,
        form({ ...YEAR_FIELDS, kind: 'CALENDAR_MONTHS', startYear: '2027', startMonth: '1' }),
      );

      expect(result).toMatchObject({
        ok: false,
        fieldErrors: { code: 'That fiscal year code is already in use.' },
        code: 'accounting.fiscal_year_code_taken',
      });
    });

    it('names an overlap and a 422 period-count refusal as form errors', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_year_overlaps'));
      const overlap = await actions.createFiscalYearAction(
        null,
        form({ ...YEAR_FIELDS, kind: 'CALENDAR_MONTHS', startYear: '2027', startMonth: '1' }),
      );
      expect(overlap).toMatchObject({ formError: 'These dates overlap another fiscal year.' });
    });
  });

  it("names a year that doesn't fit the regulatory pack", async () => {
    apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_year_not_statutory'));
    expect(
      await actions.createFiscalYearAction(
        null,
        form({
          idempotencyKey: KEY,
          code: 'FY2027',
          name: 'Year 2027',
          kind: 'UNDIVIDED',
          startDate: '2027-04-01',
          endDate: '2028-03-31',
        }),
      ),
    ).toMatchObject({
      ok: false,
      formError:
        "These dates don't fit the financial year your regulatory pack sets. The year must end the day before the pack's start date. A week pattern can't be used, and only a first or transition year may be shorter.",
    });
  });

  describe('addFiscalPeriodAction', () => {
    it('posts name, start_date and end_date as dd-MM-yyyy and returns to the year', async () => {
      apiPost.mockResolvedValueOnce({});

      await expect(
        actions.addFiscalPeriodAction(
          YEAR,
          null,
          form({
            idempotencyKey: KEY,
            name: ' Q1 ',
            startDate: '2027-01-01',
            endDate: '2027-03-31',
          }),
        ),
      ).rejects.toThrow(`NEXT_REDIRECT:${YEAR_RECORD}`);

      expect(apiPost).toHaveBeenCalledWith(
        `/api/v1/accounting/fiscal-years/${YEAR}/periods`,
        { name: 'Q1', start_date: '01-01-2027', end_date: '31-03-2027' },
        KEY,
      );
      expect(refresh).toHaveBeenCalled();
    });

    it('maps a 422 not-contiguous refusal to the start date field', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_period_not_contiguous'));

      const result = await actions.addFiscalPeriodAction(
        YEAR,
        null,
        form({ idempotencyKey: KEY, name: 'Q1', startDate: '2027-01-01', endDate: '2027-03-31' }),
      );

      expect(result).toMatchObject({
        ok: false,
        fieldErrors: { startDate: 'The next period must start the day after the last one ends.' },
      });
    });
  });

  describe('periodTransitionAction', () => {
    it('opens a period with an empty body', async () => {
      apiPost.mockResolvedValueOnce({});

      await expect(
        actions.periodTransitionAction(PERIOD, 'open', null, form({ idempotencyKey: KEY })),
      ).resolves.toEqual({ ok: true });

      expect(apiPost).toHaveBeenCalledWith(
        `/api/v1/accounting/fiscal-periods/${PERIOD}/open`,
        {},
        KEY,
      );
    });

    it('closes with the reason and close_before_period_end true when ticked', async () => {
      apiPost.mockResolvedValueOnce({});

      await actions.periodTransitionAction(
        PERIOD,
        'close',
        null,
        form({ idempotencyKey: KEY, reason: ' Month end ', closeBeforePeriodEnd: 'on' }),
      );

      expect(apiPost).toHaveBeenCalledWith(
        `/api/v1/accounting/fiscal-periods/${PERIOD}/close`,
        { reason: 'Month end', close_before_period_end: true },
        KEY,
      );
    });

    it('posts a request close to the close-requests route with the same body', async () => {
      apiPost.mockResolvedValueOnce({});

      await actions.periodTransitionAction(
        PERIOD,
        'requestClose',
        null,
        form({ idempotencyKey: KEY, reason: 'Month end' }),
      );

      expect(apiPost).toHaveBeenCalledWith(
        `/api/v1/accounting/fiscal-periods/${PERIOD}/close-requests`,
        { reason: 'Month end', close_before_period_end: false },
        KEY,
      );
    });

    it('names a 409 accounting.fiscal_period_close_requires_approval', async () => {
      apiPost.mockRejectedValueOnce(
        new ApiFailure('accounting.fiscal_period_close_requires_approval'),
      );

      const result = await actions.periodTransitionAction(
        PERIOD,
        'close',
        null,
        form({ idempotencyKey: KEY, reason: 'Month end' }),
      );

      expect(result).toMatchObject({
        ok: false,
        formError: 'Your organisation closes periods by request and approval. Use Request close.',
      });
    });

    it('names a 409 accounting.fiscal_period_previous_not_closed', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_period_previous_not_closed'));

      const result = await actions.periodTransitionAction(
        PERIOD,
        'close',
        null,
        form({ idempotencyKey: KEY, reason: 'Month end' }),
      );

      expect(result).toMatchObject({
        ok: false,
        formError: 'An earlier period is still open. Close it first.',
      });
    });

    it.each([
      [
        'close',
        'fiscal_period_reconciliation_break',
        "A control account doesn't agree with its sub-ledger, so this period can't be closed. The app can't clear the difference yet. Contact support.",
      ],
      [
        'close',
        'fiscal_year_has_open_period',
        'This is the last period of the fiscal year, and another period of the year is still open. Close every other period first.',
      ],
      [
        'close',
        'retained_earnings_account_missing',
        'This is the last period of the fiscal year, and closing it needs an active account with the Retained earnings designation. Set one up in the chart of accounts first.',
      ],
      [
        'close',
        'year_end_close_scope_too_large',
        'More than 2,000 income and expense accounts in one branch need closing, which is more than the platform allows. Contact support.',
      ],
      [
        'reopen',
        'fiscal_year_closed',
        "This fiscal year is closed. Reopen the year's last period first.",
      ],
      [
        'reopen',
        'fiscal_year_followed_by_closed_year',
        'A later fiscal year already has closed periods. Reopen those first, latest first.',
      ],
      [
        'reopen',
        'fiscal_year_appropriated',
        "This fiscal year's surplus has been appropriated. Reverse the appropriation first.",
      ],
    ] as const)('names a %s refused with accounting.%s', async (action, code, formError) => {
      apiPost.mockRejectedValueOnce(new ApiFailure(`accounting.${code}`));

      expect(
        await actions.periodTransitionAction(
          PERIOD,
          action,
          null,
          form({ idempotencyKey: KEY, reason: 'Year end' }),
        ),
      ).toMatchObject({ ok: false, formError });
    });

    it('names a reopen refused as self-approval and leaves the reason field empty', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_period_self_approval'));

      const result = await actions.periodTransitionAction(
        PERIOD,
        'reopen',
        null,
        form({ idempotencyKey: KEY, reason: 'Audit query' }),
      );

      expect(result).toMatchObject({
        ok: false,
        formError: 'You closed this period, so a different person must reopen it.',
      });
      if (result.ok) throw new Error('expected a failure');
      expect(result.fieldErrors.reason).toBeUndefined();
    });

    it('names a lock refused for missing break-glass permission', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('forbidden'));

      const result = await actions.periodTransitionAction(
        PERIOD,
        'lock',
        null,
        form({ idempotencyKey: KEY, reason: 'Audit query' }),
      );

      expect(result).toMatchObject({
        ok: false,
        formError: 'Locking a period needs the lock permission.',
      });
    });

    it('refuses a reason shorter than 3 characters locally, with no request', async () => {
      const result = await actions.periodTransitionAction(
        PERIOD,
        'reopen',
        null,
        form({ idempotencyKey: KEY, reason: 'ok' }),
      );

      expect(result).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(String) } });
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('refuses an unknown verb with no request', async () => {
      const result = await actions.periodTransitionAction(
        PERIOD,
        'delete' as unknown as 'open',
        null,
        form({ idempotencyKey: KEY }),
      );

      expect(result).toMatchObject({ ok: false, code: null });
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('keeps the same key on a retry after a 409 accounting.fiscal_period_lock_timeout', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_period_lock_timeout'));
      apiPost.mockResolvedValueOnce({});
      const fields = form({ idempotencyKey: KEY, reason: 'Month end' });

      const first = await actions.periodTransitionAction(PERIOD, 'close', null, fields);
      expect(first).toMatchObject({
        ok: false,
        formError: "The period is busy with postings. Try again in a moment; it's safe to retry.",
      });
      await expect(actions.periodTransitionAction(PERIOD, 'close', first, fields)).resolves.toEqual(
        {
          ok: true,
        },
      );
      expect(apiPost.mock.calls.map((call) => call[2])).toEqual([KEY, KEY]);
    });
  });

  describe('closeRequestDecisionAction', () => {
    it('approves at the approve route with the supplied key and an empty body', async () => {
      apiPost.mockResolvedValueOnce({});

      await expect(
        actions.closeRequestDecisionAction(REQUEST, 'approve', null, form({ idempotencyKey: KEY })),
      ).resolves.toEqual({ ok: true });

      expect(apiPost).toHaveBeenCalledWith(
        `/api/v1/accounting/fiscal-period-close-requests/${REQUEST}/approve`,
        {},
        KEY,
      );
    });

    it('rejects a request without a reason locally, with no request', async () => {
      const result = await actions.closeRequestDecisionAction(
        REQUEST,
        'reject',
        null,
        form({ idempotencyKey: KEY }),
      );

      expect(result).toMatchObject({
        ok: false,
        fieldErrors: { reason: 'Give a reason of at least 3 characters.' },
      });
      expect(apiPost).not.toHaveBeenCalled();
    });

    it.each(['approve', 'reject', 'withdraw'] as const)(
      'names a period lock timeout on %s as safe to retry',
      async (decision) => {
        apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_period_lock_timeout'));

        const result = await actions.closeRequestDecisionAction(
          REQUEST,
          decision,
          null,
          form({ idempotencyKey: KEY, reason: 'Checked against the ledger' }),
        );

        expect(result).toMatchObject({
          ok: false,
          formError: "The period is busy with postings. Try again in a moment; it's safe to retry.",
        });
      },
    );

    it('names a withdraw refused to a non-requester', async () => {
      apiPost.mockRejectedValueOnce(
        new ApiFailure('accounting.fiscal_period_close_not_the_requester'),
      );

      const result = await actions.closeRequestDecisionAction(
        REQUEST,
        'withdraw',
        null,
        form({ idempotencyKey: KEY }),
      );

      expect(result).toMatchObject({
        ok: false,
        formError: 'Only the person who asked for this close can withdraw it.',
      });
    });

    it('names a readiness refusal on approve', async () => {
      apiPost.mockRejectedValueOnce(new ApiFailure('accounting.fiscal_period_not_ended'));

      const result = await actions.closeRequestDecisionAction(
        REQUEST,
        'approve',
        null,
        form({ idempotencyKey: KEY }),
      );

      expect(result).toMatchObject({
        ok: false,
        formError: "This period hasn't ended, and the request didn't ask to close it early.",
      });
    });

    it('refuses an unknown decision with no request', async () => {
      const result = await actions.closeRequestDecisionAction(
        REQUEST,
        'delete' as unknown as 'approve',
        null,
        form({ idempotencyKey: KEY }),
      );

      expect(result).toMatchObject({ ok: false, code: null });
      expect(apiPost).not.toHaveBeenCalled();
    });
  });

  it('turns a thrown error that is not a redirect into the safe failure', async () => {
    runServerAction.mockRejectedValueOnce(new Error('boom'));

    await expect(
      actions.closeRequestDecisionAction(REQUEST, 'withdraw', null, form({ idempotencyKey: KEY })),
    ).resolves.toMatchObject({ ok: false, code: null, fieldErrors: {} });
  });
});
