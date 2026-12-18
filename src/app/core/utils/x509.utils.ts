// Minimal X.509 chain validation for x5c. No name constraints, policies or revocation.

import { base64UrlEncode } from './base64url';

const OID_SAN = '2.5.29.17';
const OID_BASIC_CONSTRAINTS = '2.5.29.19';
const OID_EC_PUBLIC_KEY = '1.2.840.10045.2.1';
const OID_RSA_ENCRYPTION = '1.2.840.113549.1.1.1';

const EC_CURVES: Record<string, { name: string; size: number }> = {
  '1.2.840.10045.3.1.7': { name: 'P-256', size: 32 },
  '1.3.132.0.34': { name: 'P-384', size: 48 },
  '1.3.132.0.35': { name: 'P-521', size: 66 },
};

const SIGNATURE_ALGORITHMS: Record<string, { kind: 'ECDSA' | 'RSASSA-PKCS1-v1_5'; hash: string }> = {
  '1.2.840.10045.4.3.2': { kind: 'ECDSA', hash: 'SHA-256' },
  '1.2.840.10045.4.3.3': { kind: 'ECDSA', hash: 'SHA-384' },
  '1.2.840.10045.4.3.4': { kind: 'ECDSA', hash: 'SHA-512' },
  '1.2.840.113549.1.1.11': { kind: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
  '1.2.840.113549.1.1.12': { kind: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' },
  '1.2.840.113549.1.1.13': { kind: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
};

export class X509Error extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'X509Error';
  }
}

export interface ParsedCertificate {
  der: Uint8Array;
  /** Full DER (tag + length + value) of tbsCertificate: the signed bytes. */
  tbs: Uint8Array;
  signatureAlgorithm: string;
  signature: Uint8Array;
  issuer: Uint8Array;
  subject: Uint8Array;
  notBefore: Date;
  notAfter: Date;
  /** Full DER of subjectPublicKeyInfo. */
  spki: Uint8Array;
  publicKeyAlgorithm: string;
  publicKeyCurve?: string;
  dnsNames: string[];
  uris: string[];
  isCa: boolean;
}

export interface ChainValidationResult {
  leaf: ParsedCertificate;
  /** True when the chain ends in one of the configured trust anchors. */
  anchored: boolean;
}

// ── DER ─────────────────────────────────────────────────────────────────────

interface Tlv { tag: number; offset: number; start: number; end: number }

function readTlv(buf: Uint8Array, offset: number): Tlv {
  if (offset + 2 > buf.length) throw new X509Error('Truncated DER');
  const tag = buf[offset];
  let length = buf[offset + 1];
  let header = 2;
  if (length & 0x80) {
    const n = length & 0x7f;
    if (n === 0 || n > 4) throw new X509Error('Unsupported DER length');
    length = 0;
    for (let i = 0; i < n; i++) length = length * 256 + buf[offset + 2 + i];
    header += n;
  }
  const start = offset + header;
  const end = start + length;
  if (end > buf.length) throw new X509Error('Truncated DER');
  return { tag, offset, start, end };
}

function childrenOf(buf: Uint8Array, tlv: Tlv): Tlv[] {
  const out: Tlv[] = [];
  let o = tlv.start;
  while (o < tlv.end) {
    const c = readTlv(buf, o);
    out.push(c);
    o = c.end;
  }
  return out;
}

function expectTag(tlv: Tlv | undefined, tag: number, what: string): Tlv {
  if (tlv?.tag !== tag) throw new X509Error(`Malformed certificate: ${what}`);
  return tlv;
}

function decodeOid(bytes: Uint8Array): string {
  if (bytes.length === 0) throw new X509Error('Empty OID');
  const parts: number[] = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let value = 0;
  for (let i = 1; i < bytes.length; i++) {
    value = value * 128 + (bytes[i] & 0x7f);
    if (!(bytes[i] & 0x80)) {
      parts.push(value);
      value = 0;
    }
  }
  return parts.join('.');
}

function oidAt(buf: Uint8Array, tlv: Tlv): string {
  return decodeOid(buf.slice(tlv.start, tlv.end));
}

function decodeTime(buf: Uint8Array, tlv: Tlv): Date {
  const s = new TextDecoder().decode(buf.slice(tlv.start, tlv.end));
  let m: RegExpMatchArray | null;
  if (tlv.tag === 0x17) {
    m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s);
    if (!m) throw new X509Error(`Invalid UTCTime: ${s}`);
    const yy = Number(m[1]);
    return new Date(Date.UTC(yy >= 50 ? 1900 + yy : 2000 + yy, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
  }
  if (tlv.tag === 0x18) {
    m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s);
    if (!m) throw new X509Error(`Invalid GeneralizedTime: ${s}`);
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
  }
  throw new X509Error('Unexpected time encoding');
}

// ── parsing ─────────────────────────────────────────────────────────────────

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.codePointAt(i) ?? 0;
  return bytes;
}

export function parseCertificate(der: Uint8Array): ParsedCertificate {
  const cert = expectTag(readTlv(der, 0), 0x30, 'Certificate');
  if (cert.end !== der.length) throw new X509Error('Trailing bytes after certificate');
  const [tbsTlv, sigAlgTlv, sigTlv] = childrenOf(der, cert);
  expectTag(tbsTlv, 0x30, 'tbsCertificate');
  expectTag(sigAlgTlv, 0x30, 'signatureAlgorithm');
  expectTag(sigTlv, 0x03, 'signatureValue');

  const tbs = childrenOf(der, tbsTlv);
  let i = 0;
  if (tbs[i]?.tag === 0xa0) i++; // version
  expectTag(tbs[i++], 0x02, 'serialNumber');
  expectTag(tbs[i++], 0x30, 'signature');
  const issuer = expectTag(tbs[i++], 0x30, 'issuer');
  const validity = expectTag(tbs[i++], 0x30, 'validity');
  const subject = expectTag(tbs[i++], 0x30, 'subject');
  const spki = expectTag(tbs[i++], 0x30, 'subjectPublicKeyInfo');

  const [notBeforeTlv, notAfterTlv] = childrenOf(der, validity);
  const [spkiAlg] = childrenOf(der, spki);
  const spkiAlgChildren = childrenOf(der, expectTag(spkiAlg, 0x30, 'spki algorithm'));
  const publicKeyAlgorithm = oidAt(der, expectTag(spkiAlgChildren[0], 0x06, 'spki algorithm oid'));
  const publicKeyCurve = spkiAlgChildren[1]?.tag === 0x06 ? oidAt(der, spkiAlgChildren[1]) : undefined;

  const { dnsNames, uris, isCa } = parseExtensions(der, tbs.slice(i).find((t) => t.tag === 0xa3));

  const sigBits = der.slice(sigTlv.start, sigTlv.end);
  return {
    der,
    tbs: der.slice(tbsTlv.offset, tbsTlv.end),
    signatureAlgorithm: oidAt(der, expectTag(childrenOf(der, sigAlgTlv)[0], 0x06, 'signature oid')),
    signature: sigBits.slice(1), // first byte = unused bits
    issuer: der.slice(issuer.offset, issuer.end),
    subject: der.slice(subject.offset, subject.end),
    notBefore: decodeTime(der, notBeforeTlv),
    notAfter: decodeTime(der, notAfterTlv),
    spki: der.slice(spki.offset, spki.end),
    publicKeyAlgorithm,
    publicKeyCurve,
    dnsNames,
    uris,
    isCa,
  };
}

/** Subject alternative names (DNS, URI) and the CA flag of basic constraints. */
function parseExtensions(
  der: Uint8Array,
  wrapper: Tlv | undefined,
): { dnsNames: string[]; uris: string[]; isCa: boolean } {
  const result = { dnsNames: [] as string[], uris: [] as string[], isCa: false };
  if (!wrapper) return result;
  const [extensions] = childrenOf(der, wrapper);
  for (const ext of childrenOf(der, expectTag(extensions, 0x30, 'extensions'))) {
    const parts = childrenOf(der, ext);
    const oid = oidAt(der, expectTag(parts[0], 0x06, 'extension oid'));
    const value = expectTag(parts[parts.length - 1], 0x04, 'extension value');
    const inner = readTlv(der, value.start);
    if (oid === OID_SAN) {
      for (const name of childrenOf(der, inner)) {
        const text = new TextDecoder().decode(der.slice(name.start, name.end));
        if (name.tag === 0x82) result.dnsNames.push(text.toLowerCase());
        if (name.tag === 0x86) result.uris.push(text);
      }
    } else if (oid === OID_BASIC_CONSTRAINTS) {
      const bc = childrenOf(der, inner);
      result.isCa = bc[0]?.tag === 0x01 && der[bc[0].start] !== 0x00;
    }
  }
  return result;
}

// ── signatures ──────────────────────────────────────────────────────────────

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** ECDSA-Sig-Value (DER SEQUENCE of r, s) → IEEE P1363 r||s, as WebCrypto expects. */
function ecdsaDerToRaw(sig: Uint8Array, size: number): Uint8Array {
  const seq = expectTag(readTlv(sig, 0), 0x30, 'ECDSA signature');
  const [r, s] = childrenOf(sig, seq);
  const out = new Uint8Array(size * 2);
  [r, s].forEach((int, idx) => {
    let bytes = sig.slice(expectTag(int, 0x02, 'ECDSA integer').start, int.end);
    while (bytes.length > size && bytes[0] === 0) bytes = bytes.slice(1);
    if (bytes.length > size) throw new X509Error('ECDSA integer too long');
    out.set(bytes, idx * size + (size - bytes.length));
  });
  return out;
}

export async function importCertificatePublicKey(cert: ParsedCertificate, hash = 'SHA-256'): Promise<CryptoKey> {
  if (cert.publicKeyAlgorithm === OID_EC_PUBLIC_KEY) {
    const curve = cert.publicKeyCurve ? EC_CURVES[cert.publicKeyCurve] : undefined;
    if (!curve) throw new X509Error('Unsupported EC curve');
    return crypto.subtle.importKey('spki', cert.spki, { name: 'ECDSA', namedCurve: curve.name }, false, ['verify']);
  }
  if (cert.publicKeyAlgorithm === OID_RSA_ENCRYPTION) {
    return crypto.subtle.importKey('spki', cert.spki, { name: 'RSASSA-PKCS1-v1_5', hash }, false, ['verify']);
  }
  throw new X509Error('Unsupported public key algorithm');
}

/** True if `cert` was signed by the key of `issuer`. */
export async function isSignedBy(cert: ParsedCertificate, issuer: ParsedCertificate): Promise<boolean> {
  const alg = SIGNATURE_ALGORITHMS[cert.signatureAlgorithm];
  if (!alg) throw new X509Error(`Unsupported signature algorithm ${cert.signatureAlgorithm}`);
  const key = await importCertificatePublicKey(issuer, alg.hash);
  if (alg.kind === 'ECDSA') {
    const curve = issuer.publicKeyCurve ? EC_CURVES[issuer.publicKeyCurve] : undefined;
    if (!curve || issuer.publicKeyAlgorithm !== OID_EC_PUBLIC_KEY) return false;
    return crypto.subtle.verify({ name: 'ECDSA', hash: alg.hash }, key, ecdsaDerToRaw(cert.signature, curve.size), cert.tbs);
  }
  if (issuer.publicKeyAlgorithm !== OID_RSA_ENCRYPTION) return false;
  return crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, cert.signature, cert.tbs);
}

// ── chain ───────────────────────────────────────────────────────────────────

function assertValidAt(cert: ParsedCertificate, now: Date, what: string): void {
  if (now < cert.notBefore || now > cert.notAfter) {
    throw new X509Error(`${what} is outside its validity period`);
  }
}

/** Validates an x5c chain (leaf first) at `now`, optionally against trust anchors. */
export async function validateCertificateChain(
  x5c: string[],
  trustAnchors: string[],
  now: Date = new Date()
): Promise<ChainValidationResult> {
  if (!x5c.length) throw new X509Error('Empty x5c');
  const chain = x5c.map((c) => parseCertificate(base64ToBytes(c)));

  chain.forEach((cert, idx) => assertValidAt(cert, now, idx === 0 ? 'Leaf certificate' : `Certificate ${idx}`));

  for (let idx = 0; idx < chain.length - 1; idx++) {
    const cert = chain[idx];
    const issuer = chain[idx + 1];
    if (!bytesEqual(cert.issuer, issuer.subject)) throw new X509Error(`Certificate ${idx} is not issued by certificate ${idx + 1}`);
    if (!issuer.isCa) throw new X509Error(`Certificate ${idx + 1} is not a CA`);
    if (!(await isSignedBy(cert, issuer))) throw new X509Error(`Invalid signature on certificate ${idx}`);
  }

  if (!trustAnchors.length) return { leaf: chain[0], anchored: false };

  const last = chain[chain.length - 1];
  for (const anchorB64 of trustAnchors) {
    const anchor = parseCertificate(base64ToBytes(anchorB64));
    if (bytesEqual(anchor.der, last.der)) return { leaf: chain[0], anchored: true };
    if (anchor.isCa && bytesEqual(last.issuer, anchor.subject) && (await isSignedBy(last, anchor))) {
      assertValidAt(anchor, now, 'Trust anchor');
      return { leaf: chain[0], anchored: true };
    }
  }
  throw new X509Error('Certificate chain does not end in a trusted anchor');
}

export async function sha256Base64Url(bytes: Uint8Array): Promise<string> {
  return base64UrlEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}
