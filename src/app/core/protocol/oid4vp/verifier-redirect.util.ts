/**
 * Same-device return of OpenID4VP 1.0 §8.2 (HAIP 1.0 §5.1): the Verifier answers the Authorization Response
 * with `{"redirect_uri": "..."}` and the Wallet MUST follow it. The value comes from a remote party, so it is
 * followed only if it is an absolute https URL on the origin of the `response_uri` the request used.
 *
 * Returns the URL to follow, or `null` when the body has no usable `redirect_uri` (cross-device, or refused).
 */
export function resolveVerifierRedirect(responseBody: string | null | undefined, responseUri: string): string | null {
  if (!responseBody) return null;

  let candidate: unknown;
  try {
    candidate = (JSON.parse(responseBody) as { redirect_uri?: unknown } | null)?.redirect_uri;
  } catch {
    return null;
  }
  if (typeof candidate !== 'string' || candidate.length === 0) return null;

  try {
    const target = new URL(candidate);
    const expected = new URL(responseUri);
    if (target.protocol !== 'https:' || target.username || target.password) {
      console.warn('[OID4VP] redirect_uri refused: not an absolute https URL.');
      return null;
    }
    if (target.origin !== expected.origin) {
      console.warn('[OID4VP] redirect_uri refused: origin differs from the response_uri.');
      return null;
    }
    return target.href;
  } catch {
    return null;
  }
}
