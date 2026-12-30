import { describe, expect, it } from 'vitest';
import { parseTransferQuery, transferListApiPath } from './transfer-query';

describe('transfer query', () => {
  it('keeps a status the platform takes and drops the rest', () => {
    const parse = (params: Record<string, string>) =>
      transferListApiPath(parseTransferQuery(new URLSearchParams(params)));
    expect(parse({ status: 'APPROVED', page: '2' })).toBe(
      '/api/v1/cash-transfers?status=APPROVED&page=2&size=20',
    );
    expect(parse({ status: 'SENT', till_id: '../x' })).toBe(
      '/api/v1/cash-transfers?page=0&size=20',
    );
  });

  it('asks for the cash of one till', () => {
    expect(transferListApiPath({ tillId: 'till', page: 0, size: 20 })).toBe(
      '/api/v1/cash-transfers?till_id=till&page=0&size=20',
    );
  });
});
