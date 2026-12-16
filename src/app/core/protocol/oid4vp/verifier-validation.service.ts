import { inject, Injectable } from '@angular/core';
import { JwtService } from '../oid4vci/jwt.service';
import { didKeyToCryptoKey } from '../../utils/did-key.utils';
import { base64UrlDecode } from '../../utils/base64url';
import {
  ParsedCertificate,
  importCertificatePublicKey,
  sha256Base64Url,
  validateCertificateChain,
} from '../../utils/x509.utils';
import { environment } from 'src/environments/environment';

/** Client Identifier Prefixes (OID4VP 1.0 §5.9.3) the wallet accepts for signed requests. */
export type ClientIdPrefix = 'x509_san_dns' | 'x509_hash' | 'decentralized_identifier';

/** What the wallet has established about the verifier after checking its signed request. */
export interface VerifiedVerifier {
  clientId: string;
  prefix: ClientIdPrefix;
  /** The value after the prefix: DNS name, certificate hash or DID. */
  identifier: string;
  /** dNSName entries of the leaf certificate (x509 prefixes only). */
  dnsNames: string[];
  /** True when the certificate chain ends in a configured trust anchor. */
  trusted: boolean;
}

export const SELF_ISSUED_AUDIENCE = 'https://self-issued.me/v2';
const CLOCK_SKEW_SECONDS = 60;
const JWS_ALGORITHMS: Record<string, { hash: string; size: number }> = {
  ES256: { hash: 'SHA-256', size: 32 },
  ES384: { hash: 'SHA-384', size: 48 },
  ES512: { hash: 'SHA-512', size: 66 },
};

/** Binds the client_id of a signed request to its signing key (x5c or DID) and checks the chain against the trust anchors. */
@Injectable({
  providedIn: 'root'
})
export class VerifierValidationService {

  private readonly jwtService = inject(JwtService);

  public async verifyAuthorizationRequest(jwt: string): Promise<VerifiedVerifier> {
    const header = this.jwtService.extractJwtHeader(jwt) as Record<string, unknown>;
    const payload = this.jwtService.extractJwtPayload(jwt) as Record<string, unknown>;

    this.verifyHeaderTyp(header);
    const clientId = this.verifyClientIdMatchesIss(payload);
    this.verifyTemporalClaims(payload);
    this.verifyAudience(payload);

    const { prefix, identifier } = this.parseClientId(clientId, payload['client_id_scheme']);
    const alg = this.signingAlgorithm(header);

    if (prefix === 'decentralized_identifier') {
      await this.verifyWithDid(jwt, header, identifier, alg);
      return { clientId, prefix, identifier, dnsNames: [], trusted: false };
    }

    const x5c = header['x5c'];
    if (!Array.isArray(x5c) || x5c.length === 0 || !x5c.every((c) => typeof c === 'string')) {
      throw new Error(`client_id prefix ${prefix} requires an x5c header`);
    }
    const { leaf, anchored } = await validateCertificateChain(x5c as string[], this.trustAnchors());
    if (!anchored) {
      // No anchors: the client_id is still bound to the certificate, but not trusted.
      console.warn('[VerifierValidation] No verifier_trust_anchors configured: verifier certificate is not anchored');
    }
    await this.verifyJws(jwt, await importCertificatePublicKey(leaf, alg.hash), alg);

    if (prefix === 'x509_san_dns') {
      if (!leaf.dnsNames.includes(identifier.toLowerCase())) {
        throw new Error(`client_id DNS name ${identifier} is not a dNSName SAN of the signing certificate`);
      }
    } else {
      await this.verifyX509Hash(leaf, identifier);
    }

    return { clientId, prefix, identifier, dnsNames: leaf.dnsNames, trusted: anchored };
  }

  private verifyHeaderTyp(header: Record<string, unknown>): void {
    const typ = header['typ'];
    if (typ !== 'oauth-authz-req+jwt') {
      throw new Error(`Invalid or missing 'typ' claim in Authorization Request. Expected: oauth-authz-req+jwt, got: ${typ}`);
    }
  }

  private verifyClientIdMatchesIss(payload: Record<string, unknown>): string {
    const iss = payload['iss'];
    const clientId = payload['client_id'];

    if (typeof clientId !== 'string' || !clientId) {
      throw new Error('client_id not found in authorization request');
    }
    if (typeof iss !== 'string' || !iss) {
      throw new Error('iss not found in authorization request');
    }
    if (clientId !== iss) {
      throw new Error('iss and client_id MUST match in the Authorization Request');
    }
    return clientId;
  }

  private verifyTemporalClaims(payload: Record<string, unknown>): void {
    const now = Math.floor(Date.now() / 1000);
    const num = (name: string): number | undefined => {
      const v = payload[name];
      if (v === undefined) return undefined;
      if (typeof v !== 'number') throw new Error(`Invalid '${name}' claim in Authorization Request`);
      return v;
    };
    const exp = num('exp');
    const nbf = num('nbf');
    const iat = num('iat');
    if (exp !== undefined && exp + CLOCK_SKEW_SECONDS < now) {
      throw new Error('Authorization Request has expired');
    }
    if (nbf !== undefined && nbf - CLOCK_SKEW_SECONDS > now) {
      throw new Error('Authorization Request is not yet valid');
    }
    if (iat !== undefined && iat - CLOCK_SKEW_SECONDS > now) {
      throw new Error('Authorization Request was issued in the future');
    }
  }

  /** OID4VP 1.0 §5.8: with static discovery the request audience is the self-issued identifier. */
  private verifyAudience(payload: Record<string, unknown>): void {
    const aud = payload['aud'];
    if (aud === undefined) return;
    const accepted = new Set([SELF_ISSUED_AUDIENCE, globalThis.location?.origin].filter(Boolean));
    const values = Array.isArray(aud) ? aud : [aud];
    if (!values.some((v) => typeof v === 'string' && accepted.has(v))) {
      throw new Error(`Authorization Request audience is not this wallet: ${JSON.stringify(aud)}`);
    }
  }

  /** OID4VP 1.0 client_id prefix, or the pre-1.0 forms (bare DID, or client_id_scheme). */
  private parseClientId(clientId: string, legacyScheme: unknown): { prefix: ClientIdPrefix; identifier: string } {
    const prefixed = /^(x509_san_dns|x509_hash|decentralized_identifier):(.+)$/.exec(clientId);
    if (prefixed) {
      const prefix = prefixed[1] as ClientIdPrefix;
      const identifier = prefixed[2];
      if (prefix === 'decentralized_identifier' && !identifier.startsWith('did:')) {
        throw new Error(`Invalid DID in client_id: ${clientId}`);
      }
      return { prefix, identifier };
    }
    if (clientId.startsWith('did:')) {
      return { prefix: 'decentralized_identifier', identifier: clientId };
    }
    if (legacyScheme === 'x509_san_dns' && /^[a-z0-9.-]+$/i.test(clientId)) {
      return { prefix: 'x509_san_dns', identifier: clientId };
    }
    throw new Error(`Unsupported client_id prefix in Authorization Request: ${clientId}`);
  }

  private signingAlgorithm(header: Record<string, unknown>): { hash: string; size: number } {
    const alg = header['alg'];
    const known = typeof alg === 'string' ? JWS_ALGORITHMS[alg] : undefined;
    if (!known) throw new Error(`Unsupported Authorization Request signing algorithm: ${String(alg)}`);
    return known;
  }

  private async verifyWithDid(
    jwt: string,
    header: Record<string, unknown>,
    did: string,
    alg: { hash: string; size: number }
  ): Promise<void> {
    const kid = header['kid'];
    if (typeof kid !== 'string' || !kid) {
      throw new Error('kid is required when client_id is a DID');
    }
    const kidDid = kid.split('#')[0];
    if (kidDid !== did) {
      throw new Error(`kid ${kid} does not belong to client_id ${did}`);
    }
    if (!did.startsWith('did:key:')) {
      throw new Error(`Unsupported DID method for verifier: ${did}`);
    }
    await this.verifyJws(jwt, await didKeyToCryptoKey(did), alg);
  }

  private async verifyX509Hash(leaf: ParsedCertificate, expectedHash: string): Promise<void> {
    const actualHash = await sha256Base64Url(leaf.der);
    if (actualHash !== expectedHash) {
      throw new Error(`x509_hash mismatch: client_id hash=${expectedHash}, computed=${actualHash}`);
    }
  }

  private async verifyJws(jwt: string, key: CryptoKey, alg: { hash: string; size: number }): Promise<void> {
    const parts = jwt.split('.');
    if (parts.length !== 3) throw new Error('Authorization Request is not a compact JWS');
    const signature = base64UrlDecode(parts[2]);
    if (signature.length !== alg.size * 2) throw new Error('Invalid Authorization Request signature length');
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: alg.hash },
      key,
      signature,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!ok) throw new Error('Invalid Authorization Request signature');
  }

  private trustAnchors(): string[] {
    return (environment.verifier_trust_anchors ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
}
