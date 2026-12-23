import { describe, expect, it } from 'vitest';
import { exchangeRatesApiPath, parseRatesQuery } from './rate-query';

const parse = (query: string) => parseRatesQuery(new URLSearchParams(query));

describe('parseRatesQuery', () => {
  it('starts at the first page with no filter', () => {
    expect(parse('')).toEqual({
      currency: null,
      type: null,
      status: null,
      from: null,
      to: null,
      page: 0,
      size: 10,
      currencyInvalid: false,
      rangeInverted: false,
    });
  });

  it('reads every filter', () => {
    expect(
      parse(
        'currency=usd&type=CLOSING&status=PENDING&from=2026-08-01&to=2026-08-31&page=2&size=20',
      ),
    ).toMatchObject({
      currency: 'USD',
      type: 'CLOSING',
      status: 'PENDING',
      from: '2026-08-01',
      to: '2026-08-31',
      page: 2,
      size: 20,
    });
  });

  it('drops values the platform would refuse', () => {
    expect(parse('type=WEEKLY&status=EXPIRED&from=2026-02-30')).toMatchObject({
      type: null,
      status: null,
      from: null,
    });
  });

  it('flags a currency that is not three letters, and never sends it', () => {
    const query = parse('currency=US');
    expect(query).toMatchObject({ currency: null, currencyInvalid: true });
    expect(exchangeRatesApiPath(query)).not.toContain('currency_code');
  });

  it('drops both dates when the range is inverted', () => {
    expect(parse('from=2026-09-05&to=2026-09-01')).toMatchObject({
      from: null,
      to: null,
      rangeInverted: true,
    });
  });
});

describe('exchangeRatesApiPath', () => {
  it('sends the platform names, with dd-MM-yyyy dates', () => {
    expect(
      exchangeRatesApiPath(
        parse('currency=USD&type=DAILY&status=APPROVED&from=2026-09-01&to=2026-09-04'),
      ),
    ).toBe(
      '/api/v1/accounting/exchange-rates?currency_code=USD&rate_type=DAILY&status=APPROVED&from=01-09-2026&to=04-09-2026&page=0&size=10',
    );
  });
});
