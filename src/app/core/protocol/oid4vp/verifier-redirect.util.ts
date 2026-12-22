/**
 * Same-device return of OpenID4VP 1.0 §8.2 (HAIP 1.0 §5.1): the Verifier answers the Authorization Response
 * with `{"redirect_uri": "..."}` and the Wallet MUST follow it. The value comes from a remote party, so it is
 * followed only if it is an absolute https URL on the origin of the `response_uri` the request used.
 *
 * - `follow`: the URL to follow.
 * - `none`: the body has no `redirect_uri` (cross-device).
 * - `refused`: the body has a `redirect_uri` that must not be followed.
 */
export type VerifierRedirect =
  | { kind: 'follow'; url: string }
  | { kind: 'none' }
  | { kind: 'refused' };

export function resolveVerifierRedirect(responseBody: string | null | undefined, responseUri: string): VerifierRedirect {
  if (!responseBody) return { kind: 'none' };

  let candidate: unknown;
  try {
    candidate = (JSON.parse(responseBody) as { redirect_uri?: unknown } | null)?.redirect_uri;
  } catch {
    return { kind: 'none' };
  }
  if (candidate === undefined || candidate === null || candidate === '') return { kind: 'none' };
  if (typeof candidate !== 'string') {
    console.warn('[OID4VP] redirect_uri refused: not a string.');
    return { kind: 'refused' };
  }

  try {
    const target = new URL(candidate);
    const expected = new URL(responseUri);
    if (target.protocol !== 'https:' || target.username || target.password) {
      console.warn('[OID4VP] redirect_uri refused: not an absolute https URL.');
      return { kind: 'refused' };
    }
    if (target.origin !== expected.origin) {
      console.warn('[OID4VP] redirect_uri refused: origin differs from the response_uri.');
      return { kind: 'refused' };
    }
    return { kind: 'follow', url: target.href };
  } catch {
    console.warn('[OID4VP] redirect_uri refused: not a URL.');
    return { kind: 'refused' };
  }
}
