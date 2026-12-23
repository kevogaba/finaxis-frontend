import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import type { SelectedContextProfile } from '@/auth/context-service';
import type { BackendProfile } from '@/auth/context.types';
import type { ProblemView } from '@/lib/api/problem';
import { renderWithProviders } from '@/test/test-utils';
import { permissionScopes } from '@/test/permission-scopes';

const { getCurrentContextProfile, getRegulatoryProfile } = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn<() => Promise<SelectedContextProfile>>(),
  getRegulatoryProfile: vi.fn<() => Promise<unknown>>(),
}));

vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile(),
}));
vi.mock('@/modules/administration/regulatory-profile/profile-service', () => ({
  getRegulatoryProfile: () => getRegulatoryProfile(),
}));
// The page settles its read with `load()`, which needs a request scope. Here a rejected read stands
// in for the failure view `load()` would settle it to: the rejection carries the problem.
vi.mock('@/lib/api/load', () => ({
  load: (promise: Promise<unknown>) =>
    promise.then(
      (value: unknown) => ({ ok: true, value }),
      (error: unknown) => ({ ok: false, problem: (error as { problem: ProblemView }).problem }),
    ),
}));

const { default: RegulatoryProfilePage } = await import('./page');

const ORGANISATION = {
  id: '14e10000-0000-4000-8000-0000000000bb',
  code: 'greenfield',
  name: 'Greenfield SACCO',
  status: 'ACTIVE',
};

const PROFILE_BASE: BackendProfile = {
  user_id: '14e10000-0000-4000-8000-0000000000aa',
  keycloak_subject: 'kc-admin',
  email: null,
  full_name: null,
  organisation: ORGANISATION,
  membership: { id: '14e10000-0000-4000-8000-0000000000cc', status: 'ACTIVE' },
  selected_branch: null,
  branches: [],
  roles: [],
  permissions: [],
  permission_scopes: [],
};

function resolved(permissions: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: {
      ...PROFILE_BASE,
      permissions,
      permission_scopes: permissionScopes(permissions),
    },
    context: {
      module: { id: 'administration', name: 'Administration' },
      organization: { id: ORGANISATION.id, name: ORGANISATION.name },
      branch: null,
    },
  });
}

const PROFILE = {
  organisationId: ORGANISATION.id,
  businessDate: '22-12-2026',
  marketCode: 'KE',
  pack: {
    code: 'KE-SASRA-NWDT',
    name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
    regulator: 'SASRA',
    licenceClass: 'NWDT',
  },
  version: {
    id: '0195f2a0-5555-7000-8000-000000000009',
    versionNumber: 1,
    effectiveFrom: '01-01-2026',
    effectiveTo: null,
  },
  supportedLanguages: ['en', 'sw'],
  defaultLanguage: 'en',
  parameters: [
    {
      key: 'min_liquidity_ratio_pct',
      valueType: 'PERCENT',
      value: '10',
      sourceCitation: 'LN 82 of 2020, reg 14(3)',
    },
    { key: 'default_language', valueType: 'LANGUAGE', value: 'en', sourceCitation: 'ADR 0060 W7' },
  ],
};

const failure = (
  code: string | null,
  title: string,
  message: string,
): { problem: ProblemView } => ({
  problem: { title, message, code, requestId: null },
});

async function show() {
  return renderWithProviders(<>{await RegulatoryProfilePage()}</>);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('RegulatoryProfilePage', () => {
  it('shows the forbidden state, with no read, to a holder without regulatory_policy.view tenant-wide', async () => {
    resolved([]);
    await show();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Regulatory profile' }),
    ).toBeInTheDocument();
    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(getRegulatoryProfile).not.toHaveBeenCalled();
  });

  it('shows the pack, the languages with the default marked, and the parameters in key order', async () => {
    resolved(['regulatory_policy.view']);
    getRegulatoryProfile.mockResolvedValue(PROFILE);
    await show();

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Regulatory pack' })).toBeInTheDocument();
    expect(screen.getByText(PROFILE.pack.name)).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Kenya')).toBeInTheDocument();
    expect(screen.getByText('This application is shown in English.')).toBeInTheDocument();
    expect(screen.getByText('English (default)')).toBeInTheDocument();
    expect(screen.getByText('Swahili')).toBeInTheDocument();

    const parameters = screen.getByRole('table', { name: 'Parameters' });
    const rows = parameters.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('Default language');
    expect(rows[1]?.textContent).toContain('Min liquidity ratio pct');
    expect(rows[1]?.textContent).toContain('10%');
    expect(rows[1]?.textContent).toContain('LN 82 of 2020, reg 14(3)');
  });

  it('answers an unbound institution with the empty state the platform names, not an error', async () => {
    resolved(['regulatory_policy.view']);
    getRegulatoryProfile.mockRejectedValue(
      failure('regulatory.binding_missing', 'This changed', 'x'),
    );
    await show();

    expect(
      screen.getByText(
        'No regulatory pack is in force for your institution yet. A platform administrator binds one.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Parameters' })).not.toBeInTheDocument();
  });

  it('explains a bound pack with no version in force on the business date', async () => {
    resolved(['regulatory_policy.view']);
    getRegulatoryProfile.mockRejectedValue(
      failure('regulatory.pack_version_missing', 'This changed', 'x'),
    );
    await show();

    expect(
      screen.getByText("Your institution's pack has no version in force on the business date."),
    ).toBeInTheDocument();
  });

  it('shows the forbidden state, not the error state, when the platform refuses the read', async () => {
    resolved(['regulatory_policy.view']);
    getRegulatoryProfile.mockRejectedValue(
      failure('forbidden', 'Forbidden', 'You are not permitted to perform this action.'),
    );
    await show();

    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
  });

  it('shows the usual error state for any other failure', async () => {
    resolved(['regulatory_policy.view']);
    getRegulatoryProfile.mockRejectedValue(
      failure(null, 'Something went wrong', "The platform didn't respond as expected."),
    );
    await show();

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });
});
