import { KNOWN_TENANTS, FALLBACK_TENANT } from './tenants.constants';

describe('tenants.constants', () => {
  it('FALLBACK_TENANT és a KNOWN_TENANTS', () => {
    expect(KNOWN_TENANTS).toContain(FALLBACK_TENANT);
  });

  it('KNOWN_TENANTS inclou dome-dev2 (DOME DEV2)', () => {
    expect(KNOWN_TENANTS).toContain('dome-dev2');
  });
});
