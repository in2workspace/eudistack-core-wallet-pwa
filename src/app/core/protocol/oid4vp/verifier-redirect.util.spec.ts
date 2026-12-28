import { resolveVerifierRedirect } from './verifier-redirect.util';

describe('resolveVerifierRedirect', () => {
  const responseUri = 'https://verifier.example.com/oid4vp/auth-response';

  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));

  it('follows an https redirect_uri on the origin of the response_uri', () => {
    expect(resolveVerifierRedirect('{"redirect_uri":"https://verifier.example.com/ok#frag"}', responseUri))
      .toEqual({ kind: 'follow', url: 'https://verifier.example.com/ok#frag' });
  });

  it.each([
    ['another origin', '{"redirect_uri":"https://evil.example.net/ok"}'],
    ['another port', '{"redirect_uri":"https://verifier.example.com:8443/ok"}'],
    ['http', '{"redirect_uri":"http://verifier.example.com/ok"}'],
    ['javascript scheme', '{"redirect_uri":"javascript:alert(1)"}'],
    ['relative', '{"redirect_uri":"/ok"}'],
    ['user info', '{"redirect_uri":"https://user:pw@verifier.example.com/ok"}'],
    ['not a string', '{"redirect_uri":42}'],
  ])('refuses %s', (_name, body) => {
    expect(resolveVerifierRedirect(body, responseUri)).toEqual({ kind: 'refused' });
  });

  it.each([
    ['no member', '{}'],
    ['a null member', '{"redirect_uri":null}'],
    ['an empty member', '{"redirect_uri":""}'],
    ['not JSON', 'ok'],
    ['empty', ''],
  ])('has nothing to follow with %s', (_name, body) => {
    expect(resolveVerifierRedirect(body, responseUri)).toEqual({ kind: 'none' });
  });
});
