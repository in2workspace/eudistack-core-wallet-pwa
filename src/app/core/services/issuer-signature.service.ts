import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from 'src/environments/environment';
import { VerifiableCredential } from '../models/verifiable-credential';
import { base64UrlDecode } from '../utils/base64url';
import { didKeyToCryptoKey } from '../utils/did-key.utils';
import { importCertificatePublicKey, validateCertificateChain } from '../utils/x509.utils';

export type IssuerSignatureStatus = 'trusted' | 'untrusted' | 'invalid' | 'unverifiable';

export interface IssuerSignatureResult {
  status: IssuerSignatureStatus;
  /** Issuer identifier (`iss`) of the signed credential. */
  issuer?: string;
  /** Key that verified the signature: the issuer's own status list must verify with it too. */
  key?: CryptoKey;
  reason?: string;
}

interface JwsAlgorithm {
  name: 'ECDSA' | 'RSASSA-PKCS1-v1_5';
  hash: string;
  /** ECDSA coordinate size: a raw JWS signature is 2 × size bytes. */
  size?: number;
  curve?: string;
}

const JWS_ALGORITHMS: Record<string, JwsAlgorithm> = {
  ES256: { name: 'ECDSA', hash: 'SHA-256', size: 32, curve: 'P-256' },
  ES384: { name: 'ECDSA', hash: 'SHA-384', size: 48, curve: 'P-384' },
  ES512: { name: 'ECDSA', hash: 'SHA-512', size: 66, curve: 'P-521' },
  RS256: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
  RS384: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' },
  RS512: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
};

const METADATA_TIMEOUT_MS = 10_000;

class UnverifiableError extends Error {}

/**
 * Issuer signature of credentials and status lists. Key sources: x5c (issuer_trust_anchors),
 * did:key or jwt-vc-issuer metadata (trusted_issuers). A header `jwk` is at most "untrusted".
 */
@Injectable({ providedIn: 'root' })
export class IssuerSignatureService {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Promise<IssuerSignatureResult>>();

  /** Issuer signature of a stored credential (its signed copy, `credentialEncoded`). */
  public verifyCredential(credential: VerifiableCredential): Promise<IssuerSignatureResult> {
    const encoded = credential.credentialEncoded;
    if (!encoded) return Promise.resolve({ status: 'unverifiable', reason: 'no signed copy of the credential' });
    return this.verifyEncoded(encoded);
  }

  /** Issuer signature of a compact JWT or SD-JWT (`<issuer-jwt>~<disclosures>~`). */
  public verifyEncoded(encoded: string): Promise<IssuerSignatureResult> {
    const jwt = encoded.split('~')[0];
    const cached = this.cache.get(jwt);
    if (cached) return cached;
    const result = this.verifyJwt(jwt).then((r) => {
      // A key that could not be fetched may be reachable later: do not remember that outcome.
      if (r.status === 'unverifiable') this.cache.delete(jwt);
      return r;
    });
    this.cache.set(jwt, result);
    return result;
  }

  /** Status list signed with the credential's key or a trusted one (Token Status List: `sub` = its URL). */
  public async verifyStatusList(statusListJwt: string, credential: VerifiableCredential, url: string): Promise<boolean> {
    let parts: { header: Record<string, unknown>; payload: Record<string, unknown> };
    try {
      parts = decodeJwt(statusListJwt);
    } catch {
      return false;
    }
    // A Token Status List names the URL it was published at in `sub` (a W3C list uses `sub` otherwise).
    const sub = parts.payload['sub'];
    if (parts.payload['status_list'] && typeof sub === 'string' && sub !== url) return false;

    const credentialSignature = await this.verifyCredential(credential);
    const alg = JWS_ALGORITHMS[String(parts.header['alg'])];
    if (credentialSignature.key && alg && (await verifyJwsSignature(statusListJwt, credentialSignature.key, alg))) {
      return true;
    }
    return (await this.verifyJwt(statusListJwt)).status === 'trusted';
  }

  private async verifyJwt(jwt: string): Promise<IssuerSignatureResult> {
    // Other formats (mso_mdoc...) are not JWS: this service cannot check them, which is not a forgery.
    if (jwt.split('.').length !== 3) return { status: 'unverifiable', reason: 'not a compact JWS' };
    let header: Record<string, unknown>;
    let payload: Record<string, unknown>;
    try {
      ({ header, payload } = decodeJwt(jwt));
    } catch {
      return { status: 'invalid', reason: 'not a compact JWS' };
    }
    const issuer = issuerOf(payload);
    const alg = JWS_ALGORITHMS[String(header['alg'])];
    if (!alg) return { status: 'unverifiable', issuer, reason: `unsupported algorithm ${String(header['alg'])}` };

    let resolved: { key: CryptoKey; trusted: boolean };
    try {
      resolved = await this.resolveIssuerKey(header, issuer, alg);
    } catch (e: unknown) {
      if (e instanceof UnverifiableError) return { status: 'unverifiable', issuer, reason: e.message };
      // A broken or expired certificate chain, or a key that does not fit the algorithm.
      return { status: 'invalid', issuer, reason: e instanceof Error ? e.message : String(e) };
    }

    if (!(await verifyJwsSignature(jwt, resolved.key, alg))) {
      return { status: 'invalid', issuer, reason: 'signature does not match the issuer key' };
    }
    return { status: resolved.trusted ? 'trusted' : 'untrusted', issuer, key: resolved.key };
  }

  private async resolveIssuerKey(
    header: Record<string, unknown>,
    issuer: string | undefined,
    alg: JwsAlgorithm
  ): Promise<{ key: CryptoKey; trusted: boolean }> {
    const x5c = header['x5c'];
    if (Array.isArray(x5c) && x5c.length > 0 && x5c.every((c) => typeof c === 'string')) {
      const { leaf } = await validateCertificateChain(x5c as string[], []);
      const anchors = splitList(environment.issuer_trust_anchors);
      let anchored = false;
      if (anchors.length) {
        try {
          anchored = (await validateCertificateChain(x5c as string[], anchors)).anchored;
        } catch {
          anchored = false;
        }
      }
      return { key: await importCertificatePublicKey(leaf, alg.hash), trusted: anchored };
    }

    const kid = typeof header['kid'] === 'string' ? (header['kid'] as string) : undefined;
    const did = [issuer, kid?.split('#')[0]].find((v) => v?.startsWith('did:key:'));
    if (did) {
      if (alg.name !== 'ECDSA' || alg.curve !== 'P-256') throw new Error('did:key issuers sign with ES256');
      return { key: await didKeyToCryptoKey(did), trusted: isTrustedIssuer(did) };
    }

    if (issuer?.startsWith('https://')) {
      const jwk = await this.issuerMetadataKey(issuer, kid);
      return { key: await importJwk(jwk, alg), trusted: isTrustedIssuer(issuer) };
    }

    const embedded = header['jwk'];
    if (embedded && typeof embedded === 'object') {
      return { key: await importJwk(embedded as JsonWebKey, alg), trusted: false };
    }
    throw new UnverifiableError('no way to obtain the issuer key');
  }

  /** SD-JWT VC issuer key discovery: `https://host/.well-known/jwt-vc-issuer/<path of iss>`. */
  private async issuerMetadataKey(issuer: string, kid: string | undefined): Promise<JsonWebKey> {
    const url = new URL(issuer);
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
    let metadata: { issuer?: string; jwks?: { keys?: JsonWebKey[] }; jwks_uri?: string };
    try {
      metadata = await this.getJson(`${url.origin}/.well-known/jwt-vc-issuer${path}`);
    } catch {
      throw new UnverifiableError('issuer metadata not reachable');
    }
    if (metadata.issuer !== issuer) throw new Error('issuer metadata belongs to another issuer');

    let keys = metadata.jwks?.keys;
    if (!keys && metadata.jwks_uri) {
      try {
        keys = (await this.getJson<{ keys?: JsonWebKey[] }>(metadata.jwks_uri)).keys;
      } catch {
        throw new UnverifiableError('issuer jwks_uri not reachable');
      }
    }
    if (!keys?.length) throw new UnverifiableError('issuer metadata publishes no keys');
    if (!kid) {
      if (keys.length !== 1) throw new UnverifiableError('several issuer keys and no kid');
      return keys[0];
    }
    const key = keys.find((k) => (k as { kid?: string }).kid === kid);
    if (!key) throw new UnverifiableError(`issuer key ${kid} not published`);
    return key;
  }

  private getJson<T>(url: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(url).pipe(timeout(METADATA_TIMEOUT_MS)));
  }
}

function decodeJwt(jwt: string): { header: Record<string, unknown>; payload: Record<string, unknown> } {
  const parts = jwt.split('.');
  if (parts.length !== 3) throw new Error('not a compact JWS');
  const json = (segment: string) => JSON.parse(new TextDecoder().decode(base64UrlDecode(segment))) as Record<string, unknown>;
  return { header: json(parts[0]), payload: json(parts[1]) };
}

function issuerOf(payload: Record<string, unknown>): string | undefined {
  const fromVc = (payload['vc'] as { issuer?: unknown } | undefined)?.issuer;
  for (const candidate of [payload['iss'], payload['issuer'], fromVc]) {
    if (typeof candidate === 'string') return candidate;
    const id = (candidate as { id?: unknown } | undefined)?.id;
    if (typeof id === 'string') return id;
  }
  return undefined;
}

async function verifyJwsSignature(jwt: string, key: CryptoKey, alg: JwsAlgorithm): Promise<boolean> {
  const parts = jwt.split('.');
  if (parts.length !== 3) return false;
  try {
    const signature = base64UrlDecode(parts[2]);
    if (alg.name === 'ECDSA' && signature.length !== alg.size! * 2) return false;
    const params = alg.name === 'ECDSA' ? { name: 'ECDSA', hash: alg.hash } : { name: alg.name };
    return await crypto.subtle.verify(params, key, signature, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch {
    // A key of another type or curve than the algorithm: not a valid signature.
    return false;
  }
}

function importJwk(jwk: JsonWebKey, alg: JwsAlgorithm): Promise<CryptoKey> {
  const { kty, crv, x, y, n, e } = jwk;
  const publicOnly = kty === 'EC' ? { kty, crv, x, y } : { kty, n, e };
  const params = alg.name === 'ECDSA'
    ? { name: 'ECDSA', namedCurve: alg.curve! }
    : { name: alg.name, hash: alg.hash };
  return crypto.subtle.importKey('jwk', publicOnly, params, false, ['verify']);
}

function splitList(value: string | undefined): string[] {
  return (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function isTrustedIssuer(issuer: string): boolean {
  return splitList(environment.trusted_issuers).includes(issuer);
}
