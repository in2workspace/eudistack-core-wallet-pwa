import { isBackendUrl } from './backend-url.util';

describe('isBackendUrl', () => {
  const server = 'https://wallet.example.com/business-wallet';

  it('matches a URL under the backend path', () => {
    expect(isBackendUrl(`${server}/api/v1/credentials?x=1`, server)).toBe(true);
  });

  it('matches the backend path itself', () => {
    expect(isBackendUrl(server, server)).toBe(true);
  });

  it('ignores a trailing slash in the configured URL', () => {
    expect(isBackendUrl(`${server}/api/v1/credentials`, `${server}/`)).toBe(true);
  });

  it('does not match a sibling path that only shares the prefix', () => {
    expect(isBackendUrl('https://wallet.example.com/business-wallet-evil/api', server)).toBe(false);
  });

  it('does not match a host that only shares the prefix when the server URL has no path', () => {
    expect(isBackendUrl('https://wallet.example.com.attacker.tld/api', 'https://wallet.example.com')).toBe(false);
  });

  it('matches any path of the same origin when the server URL has no path', () => {
    expect(isBackendUrl('https://wallet.example.com/api/v1/credentials', 'https://wallet.example.com')).toBe(true);
  });

  it('does not match another port or scheme', () => {
    expect(isBackendUrl('http://wallet.example.com/business-wallet/api', server)).toBe(false);
    expect(isBackendUrl('https://wallet.example.com:8443/business-wallet/api', server)).toBe(false);
  });

  it('does not match a URL with userinfo that hides another host', () => {
    expect(isBackendUrl('https://wallet.example.com@attacker.tld/business-wallet/api', server)).toBe(false);
  });

  it('never matches a relative or unparsable URL', () => {
    expect(isBackendUrl('/business-wallet/api', server)).toBe(false);
    expect(isBackendUrl('assets/i18n/es.json', server)).toBe(false);
    expect(isBackendUrl(`${server}/api`, 'not a url')).toBe(false);
  });
});
