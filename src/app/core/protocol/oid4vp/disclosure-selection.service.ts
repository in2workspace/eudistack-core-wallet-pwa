import { inject, Injectable } from '@angular/core';
import { VerifiableCredential } from '../../models/verifiable-credential';
import { JwtService } from '../oid4vci/jwt.service';
import { DecodedDisclosure, SdJwtParserService } from '../oid4vci/sd-jwt-parser.service';
import { DcqlCredentialQuery, DcqlQuery } from './authorization-request.model';

/** A DCQL claim path element: a key, an array index, or null / '*' for every array element. */
export type ClaimPathElement = string | number | null;
export type ClaimPath = ClaimPathElement[];

/** Keeps only the SD-JWT disclosures needed for the claims of the matching DCQL query (all if it names none). */
@Injectable({ providedIn: 'root' })
export class DisclosureSelectionService {

  private readonly sdJwtParser = inject(SdJwtParserService);
  private readonly jwtService = inject(JwtService);

  /** The credential query of `dcqlQuery` that the chosen credential answers, for the given format. */
  public findCredentialQuery(dcqlQuery: DcqlQuery | undefined, credential: VerifiableCredential | undefined, format: string): DcqlCredentialQuery | undefined {
    if (!dcqlQuery?.credentials?.length) return undefined;
    for (const credQuery of dcqlQuery.credentials) {
      if (credQuery.format !== format) continue;
      if (format === 'jwt_vc_json') {
        const credDef = credQuery.meta?.['credential_definition'] as Record<string, unknown> | undefined;
        const requiredTypes = credDef?.['type'] as string[] | undefined;
        if (!requiredTypes || requiredTypes.every((t) => (credential?.type as string[] | undefined)?.includes(t))) return credQuery;
      }
      if (format === 'dc+sd-jwt') {
        const vctValues = credQuery.meta?.['vct_values'] as string[] | undefined;
        if (!vctValues || credential?.type?.some((t: string) => vctValues.includes(t))) return credQuery;
      }
    }
    return undefined;
  }

  /** Requested claim paths, or null for the whole credential. */
  public requestedClaimPaths(dcqlQuery: DcqlQuery | undefined, credential: VerifiableCredential | undefined): ClaimPath[] | null {
    const credQuery = this.findCredentialQuery(dcqlQuery, credential, 'dc+sd-jwt');
    const claims = credQuery?.claims;
    if (!credQuery || !claims?.length) return null;

    const claimSets = credQuery.claim_sets;
    if (claimSets?.length) {
      const subject = credential?.credentialSubject as unknown;
      const byId = new Map(claims.filter((c) => c.id).map((c) => [c.id as string, c]));
      const sets = claimSets.map((ids) => ids.map((id) => byId.get(id)).filter((c) => !!c));
      // The verifier lists claim sets by preference: answer with the first one this credential holds.
      const chosen = sets.find((set) => set.length > 0 && set.every((c) => hasValueAt(subject, c!.path as ClaimPath))) ?? sets[0];
      if (chosen?.length) return chosen.map((c) => c!.path as ClaimPath);
    }
    return claims.map((c) => c.path as ClaimPath);
  }

  /** The SD-JWT with only the disclosures `paths` need (unchanged when null). */
  public filterPresentation(sdJwtCompact: string, paths: ClaimPath[] | null): string {
    if (paths === null) return sdJwtCompact;

    const { issuerJwt, disclosures } = this.sdJwtParser.split(sdJwtCompact);
    const payload = this.jwtService.extractJwtPayload(issuerJwt) as Record<string, unknown>;
    const byDigest = new Map<string, DecodedDisclosure>();
    for (const encoded of disclosures) {
      byDigest.set(this.sdJwtParser.computeDigest(encoded), this.sdJwtParser.decodeDisclosure(encoded));
    }

    const kept = new Set<string>();
    for (const path of paths) visitPath(payload, path, byDigest, kept);

    const selected = disclosures.filter((d) => kept.has(d));
    return [issuerJwt, ...selected, ''].join('~');
  }
}

/** Keeps the disclosures met on the way down `path`, then everything under where it ends. */
function visitPath(node: unknown, path: ClaimPath, byDigest: Map<string, DecodedDisclosure>, kept: Set<string>): void {
  if (path.length === 0) {
    keepAll(node, byDigest, kept);
    return;
  }
  const [head, ...rest] = path;

  if (Array.isArray(node)) {
    for (const i of arrayIndices(node, head)) {
      const hidden = arrayElementDisclosure(node[i], byDigest);
      if (hidden) {
        kept.add(hidden.encoded);
        visitPath(hidden.claimValue, rest, byDigest, kept);
      } else {
        visitPath(node[i], rest, byDigest, kept);
      }
    }
    return;
  }
  visitObject(node, head, rest, byDigest, kept);
}

/** The indices a path element selects in an array: all for null or '*', one for a valid index. */
function arrayIndices(node: unknown[], head: ClaimPathElement): number[] {
  if (head === null || head === '*') return node.map((_, i) => i);
  if (typeof head === 'number' && head >= 0 && head < node.length) return [head];
  return [];
}

function visitObject(
  node: unknown,
  head: ClaimPathElement,
  rest: ClaimPath,
  byDigest: Map<string, DecodedDisclosure>,
  kept: Set<string>,
): void {
  if (!isObject(node) || typeof head !== 'string') return;
  if (head in node && head !== '_sd') {
    visitPath(node[head], rest, byDigest, kept);
    return;
  }
  for (const digest of sdDigests(node)) {
    const disclosure = byDigest.get(digest);
    if (disclosure?.claimName === head) {
      kept.add(disclosure.encoded);
      visitPath(disclosure.claimValue, rest, byDigest, kept);
    }
  }
}

/** Keeps every disclosure reachable inside `node` (a requested claim is shared whole). */
function keepAll(node: unknown, byDigest: Map<string, DecodedDisclosure>, kept: Set<string>): void {
  if (Array.isArray(node)) {
    for (const element of node) {
      const hidden = arrayElementDisclosure(element, byDigest);
      if (hidden) {
        kept.add(hidden.encoded);
        keepAll(hidden.claimValue, byDigest, kept);
      } else {
        keepAll(element, byDigest, kept);
      }
    }
    return;
  }
  if (!isObject(node)) return;
  for (const digest of sdDigests(node)) {
    const disclosure = byDigest.get(digest);
    if (disclosure) {
      kept.add(disclosure.encoded);
      keepAll(disclosure.claimValue, byDigest, kept);
    }
  }
  for (const [key, value] of Object.entries(node)) {
    if (key !== '_sd') keepAll(value, byDigest, kept);
  }
}

function arrayElementDisclosure(element: unknown, byDigest: Map<string, DecodedDisclosure>): DecodedDisclosure | undefined {
  if (!isObject(element) || typeof element['...'] !== 'string') return undefined;
  return byDigest.get(element['...']);
}

function sdDigests(node: Record<string, unknown>): string[] {
  const sd = node['_sd'];
  return Array.isArray(sd) ? sd.filter((d): d is string => typeof d === 'string') : [];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** True when the (already disclosed, wallet-side) credential subject has a value at `path`. */
function hasValueAt(root: unknown, path: ClaimPath): boolean {
  let current: unknown[] = [root];
  for (const element of path) {
    const next: unknown[] = [];
    for (const node of current) {
      if (Array.isArray(node)) {
        if (element === null || element === '*') next.push(...node);
        else if (typeof element === 'number' && element < node.length) next.push(node[element]);
      } else if (isObject(node) && typeof element === 'string' && element in node) {
        next.push(node[element]);
      }
    }
    current = next;
  }
  return current.some((v) => v !== undefined && v !== null && v !== '');
}
