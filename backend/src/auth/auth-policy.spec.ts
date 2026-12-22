import { hasEffectiveRole, legacyTransportAllowed } from './auth-policy';

describe('W14 ADR-0001 auth policy', () => {
  it('never allows the legacy transport in production, for any record', () => {
    const production = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;
    expect(legacyTransportAllowed('PILOT', production)).toBe(false);
    expect(legacyTransportAllowed('QUARANTINED', production)).toBe(false);
    expect(legacyTransportAllowed(undefined, production)).toBe(false);
  });

  it('never allows the legacy transport for a PILOT record outside production', () => {
    const test = { NODE_ENV: 'test' } as NodeJS.ProcessEnv;
    expect(legacyTransportAllowed('PILOT', test)).toBe(false);
    expect(legacyTransportAllowed('QUARANTINED', test)).toBe(true);
  });

  it('decides PILOT roles by role/accountStatus, ignoring legacy userType', () => {
    const base = {
      status: 'active' as const,
      recordContract: 'PILOT' as const,
    };
    expect(
      hasEffectiveRole(
        {
          ...base,
          userType: 'user',
          role: 'super_admin',
          accountStatus: 'ACTIVE',
        },
        'super_admin',
      ),
    ).toBe(true);
    expect(
      hasEffectiveRole(
        {
          ...base,
          userType: 'super_admin',
          role: 'user',
          accountStatus: 'ACTIVE',
        },
        'super_admin',
      ),
    ).toBe(false);
    expect(
      hasEffectiveRole(
        {
          ...base,
          userType: 'user',
          role: 'super_admin',
          accountStatus: 'BLOCKED',
        },
        'super_admin',
      ),
    ).toBe(false);
  });
});
