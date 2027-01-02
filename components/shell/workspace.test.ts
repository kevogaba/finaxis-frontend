import { describe, expect, it } from 'vitest';
import { administrationModule, platformAdministrationModule } from '@/config/application-context';
import { resolveWorkspace } from './workspace';

describe('resolveWorkspace', () => {
  it('resolves /accounting to the Accounting workspace', () => {
    expect(resolveWorkspace('/accounting', administrationModule)).toEqual({
      id: 'accounting',
      name: 'Accounting',
    });
  });

  it('resolves a page under /accounting to the Accounting workspace', () => {
    expect(resolveWorkspace('/accounting/journals/123', administrationModule)).toEqual({
      id: 'accounting',
      name: 'Accounting',
    });
  });

  it('does not treat a path that only starts with /accounting as the workspace', () => {
    expect(resolveWorkspace('/accountingx', administrationModule)).toEqual({
      id: 'administration',
      name: 'Administration',
    });
  });

  it('resolves /members and its pages to the Members workspace', () => {
    const members = { id: 'members', name: 'Members' };
    expect(resolveWorkspace('/members', administrationModule)).toEqual(members);
    expect(resolveWorkspace('/members/find', administrationModule)).toEqual(members);
    expect(resolveWorkspace('/membersx', administrationModule).id).toBe('administration');
  });

  it('resolves /payments and its pages to the Payments workspace', () => {
    const payments = { id: 'payments', name: 'Payments' };
    expect(resolveWorkspace('/payments', administrationModule)).toEqual(payments);
    expect(resolveWorkspace('/payments/file-layouts', administrationModule)).toEqual(payments);
    expect(resolveWorkspace('/paymentsx', administrationModule).id).toBe('administration');
  });

  it('resolves /deposits and its pages to the Deposits and savings workspace', () => {
    const deposits = { id: 'deposits', name: 'Deposits and savings' };
    expect(resolveWorkspace('/deposits', administrationModule)).toEqual(deposits);
    expect(resolveWorkspace('/deposits/products', administrationModule)).toEqual(deposits);
  });

  it('resolves /loans and its pages to the Loans workspace', () => {
    const loans = { id: 'loans', name: 'Loans' };
    expect(resolveWorkspace('/loans', administrationModule)).toEqual(loans);
    expect(resolveWorkspace('/loans/products', administrationModule)).toEqual(loans);
  });

  it('resolves /shares and its pages to the Shares workspace', () => {
    const shares = { id: 'shares', name: 'Shares' };
    expect(resolveWorkspace('/shares', administrationModule)).toEqual(shares);
    expect(resolveWorkspace('/shares/products', administrationModule)).toEqual(shares);
    expect(resolveWorkspace('/sharesx', administrationModule).id).toBe('administration');
  });

  it('gives Home, and the page that decides on it, to no module', () => {
    const home = { id: 'home', name: 'Home' };
    expect(resolveWorkspace('/home', administrationModule)).toEqual(home);
    expect(resolveWorkspace('/start', administrationModule)).toEqual(home);
    expect(resolveWorkspace('/homes', administrationModule).id).toBe('administration');
  });

  it('resolves every other path to the context module', () => {
    expect(resolveWorkspace('/admin/users', administrationModule)).toEqual({
      id: 'administration',
      name: 'Administration',
    });
    expect(resolveWorkspace('/platform-admin', platformAdministrationModule)).toEqual({
      id: 'platform-administration',
      name: 'Platform Administration',
    });
  });
});
