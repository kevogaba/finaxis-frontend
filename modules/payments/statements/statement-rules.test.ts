import { describe, expect, it } from 'vitest';
import {
  coverageOf,
  explainFinding,
  importsStatements,
  lineFigures,
  matchesStatements,
  periodOf,
} from './statement-rules';

const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const COUNTS = { UNMATCHED: 0, MATCHED: 3, CREATED_RECEIPT: 2, EXPLAINED: 1, IGNORED: 0 };

describe('who works with statements', () => {
  it('imports only with a view of the accounts, and compares again without it', () => {
    const importer = ['statement.view', 'statement.import'];
    expect(importsStatements(holder(...importer))).toBe(false);
    expect(importsStatements(holder(...importer, 'settlement_account.view'))).toBe(true);
    expect(matchesStatements(holder(...importer))).toBe(true);
    expect(matchesStatements(holder('statement.view'))).toBe(false);
  });
});

describe('how far the statements of an account go', () => {
  const TODAY = '2026-09-07';
  const statement = (status: 'PARSED' | 'MATCHED' | 'REFUSED', from: string, to: string) => ({
    status,
    from,
    to,
  });

  it('goes up to the latest day of a file that was read, across a month', () => {
    expect(
      coverageOf(
        [
          statement('MATCHED', '31-08-2026', '31-08-2026'),
          statement('PARSED', '01-09-2026', '04-09-2026'),
        ],
        TODAY,
      ),
    ).toEqual({ upTo: '04-09-2026', coversToday: false });
  });

  it('covers today only by a file that was accepted', () => {
    expect(coverageOf([statement('REFUSED', '07-09-2026', '07-09-2026')], TODAY)).toEqual({
      upTo: null,
      coversToday: false,
    });
    expect(coverageOf([statement('PARSED', '05-09-2026', '09-09-2026')], TODAY).coversToday).toBe(
      true,
    );
  });
});

describe('what a statement says', () => {
  it('gives one day once', () => {
    expect(periodOf({ from: '07-09-2026', to: '07-09-2026' })).toBe('7 Sep 2026');
    expect(periodOf({ from: '05-09-2026', to: '07-09-2026' })).toBe('5 Sep 2026 to 7 Sep 2026');
  });

  it('counts what became of the lines', () => {
    const figures = lineFigures({ lineCount: 1200, newLineCount: 1199 }, COUNTS);
    expect(figures.map(({ amount }) => amount)).toEqual(['1,200', '4', '2', '0']);
    expect(figures[0]?.caption).toBe('1 was in an earlier file');
    expect(figures[1]?.caption).toBe('1 is explained by a journal');
    expect(figures[3]?.caption).toBe('Every line is settled');
    expect(
      lineFigures({ lineCount: 6, newLineCount: 6 }, { ...COUNTS, UNMATCHED: 1 })[3]?.caption,
    ).toBe('Nothing explains them yet');
  });

  it('explains a problem it does not know too', () => {
    expect(explainFinding('DATE_INVALID')[0]).toBe('The date can’t be read');
    expect(explainFinding('SOMETHING_NEW')[0]).toBe('This line can’t be read');
  });
});
