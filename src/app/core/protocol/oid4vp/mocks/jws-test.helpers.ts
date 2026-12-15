/** Test-only helpers to build signed Authorization Requests with real WebCrypto (Node). */
// No Node typings in the spec tsconfig: borrow Node's implementations the way setup-jest.ts does.
const { webcrypto } = jest.requireActual<{ webcrypto: Crypto }>('node:crypto');
const { TextEncoder: NodeTextEncoder, TextDecoder: NodeTextDecoder } =
  jest.requireActual<{ TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }>('node:util');

/** jsdom has no SubtleCrypto (and older ones no TextEncoder): borrow Node's for crypto tests. */
export function installNodeWebCrypto(): void {
  Object.defineProperty(globalThis.crypto, 'subtle', { value: webcrypto.subtle, configurable: true, writable: true });
  if (!globalThis.TextEncoder) Object.defineProperty(globalThis, 'TextEncoder', { value: NodeTextEncoder, configurable: true });
  if (!globalThis.TextDecoder) Object.defineProperty(globalThis, 'TextDecoder', { value: NodeTextDecoder, configurable: true });
}

export function b64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

export function b64url(bytes: Uint8Array): string {
  return b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function b64urlJson(value: unknown): string {
  return b64url(new NodeTextEncoder().encode(JSON.stringify(value)));
}

export async function sha256B64url(bytes: Uint8Array): Promise<string> {
  return b64url(new Uint8Array(await webcrypto.subtle.digest('SHA-256', bytes)));
}

export async function importPkcs8(pkcs8B64: string): Promise<CryptoKey> {
  return webcrypto.subtle.importKey('pkcs8', fromB64(pkcs8B64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

export async function signJws(header: Record<string, unknown>, payload: Record<string, unknown>, key: CryptoKey): Promise<string> {
  const input = `${b64urlJson(header)}.${b64urlJson(payload)}`;
  const sig = await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new NodeTextEncoder().encode(input));
  return `${input}.${b64url(new Uint8Array(sig))}`;
}

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes: Uint8Array): string {
  let n = BigInt('0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''));
  let out = '';
  while (n > 0n) {
    out = BASE58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
}

/** A fresh P-256 key pair and its did:key (multicodec p256-pub 0x1200, compressed point). */
export async function generateDidKey(): Promise<{ did: string; privateKey: CryptoKey }> {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const raw = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  const compressed = new Uint8Array(33);
  compressed[0] = raw[64] % 2 === 0 ? 0x02 : 0x03;
  compressed.set(raw.slice(1, 33), 1);
  const multicodec = new Uint8Array([0x80, 0x24, ...compressed]);
  return { did: `did:key:z${base58(multicodec)}`, privateKey: pair.privateKey };
}
