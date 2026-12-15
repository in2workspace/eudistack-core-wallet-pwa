import { resolveVerifierRedirect } from './verifier-redirect.util';

describe('resolveVerifierRedirect', () => {
  const responseUri = 'https://verifier.example.com/oid4vp/auth-response';

  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));

  it('accepts an https redirect_uri on the origin of the response_uri', () => {
    expect(resolveVerifierRedirect('{"redirect_uri":"https://verifier.example.com/ok#frag"}', responseUri))
      .toBe('https://verifier.example.com/ok#frag');
  });

  it.each([
    ['another origin', '{"redirect_uri":"https://evil.example.net/ok"}'],
    ['another port', '{"redirect_uri":"https://verifier.example.com:8443/ok"}'],
    ['http', '{"redirect_uri":"http://verifier.example.com/ok"}'],
    ['javascript scheme', '{"redirect_uri":"javascript:alert(1)"}'],
    ['relative', '{"redirect_uri":"/ok"}'],
    ['user info', '{"redirect_uri":"https://user:pw@verifier.example.com/ok"}'],
    ['not a string', '{"redirect_uri":42}'],
    ['no member', '{}'],
    ['not JSON', 'ok'],
    ['empty', ''],
  ])('refuses %s', (_name, body) => {
    expect(resolveVerifierRedirect(body, responseUri)).toBeNull();
  });
});
