import { TestBed } from '@angular/core/testing';
import { DisclosureSelectionService } from './disclosure-selection.service';
import { SdJwtParserService } from '../oid4vci/sd-jwt-parser.service';
import { DcqlQuery } from './authorization-request.model';
import { VerifiableCredential } from '../../models/verifiable-credential';

// Only the disclosures the verifier asked for leave the wallet.

const VCT = 'urn:es.cgcom:doctorid:1';

function b64urlJson(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

let service: DisclosureSelectionService;
let parser: SdJwtParserService;

beforeEach(() => {
  TestBed.configureTestingModule({});
  service = TestBed.inject(DisclosureSelectionService);
  parser = TestBed.inject(SdJwtParserService);
});

afterEach(() => TestBed.resetTestingModule());

/** Disclosure helper: returns the encoded disclosure and its digest. */
function disclose(name: string | null, value: unknown, salt = Math.random().toString(36).slice(2)) {
  const encoded = b64urlJson(name === null ? [salt, value] : [salt, name, value]);
  return { encoded, digest: parser.computeDigest(encoded) };
}

function sdJwt(payload: Record<string, unknown>, disclosures: string[]): string {
  const issuerJwt = `${b64urlJson({ alg: 'ES256', typ: 'dc+sd-jwt' })}.${b64urlJson(payload)}.sig`;
  return `${issuerJwt}~${disclosures.map((d) => `${d}~`).join('')}`;
}

function presentedClaimNames(compact: string): string[] {
  return parser.split(compact).disclosures.map((d) => parser.decodeDisclosure(d).claimName);
}

function doctorCredential(subject: Record<string, unknown> = {}): VerifiableCredential {
  return { id: 'urn:uuid:1', type: ['VerifiableCredential', VCT], credentialSubject: subject } as unknown as VerifiableCredential;
}

function query(claims?: DcqlQuery['credentials'][0]['claims'], extra: Record<string, unknown> = {}): DcqlQuery {
  return { credentials: [{ id: 'carne', format: 'dc+sd-jwt', meta: { vct_values: [VCT] }, claims, ...extra }] };
}

describe('DisclosureSelectionService.requestedClaimPaths', () => {
  it('asks for the whole credential when there is no DCQL query', () => {
    expect(service.requestedClaimPaths(undefined, doctorCredential())).toBeNull();
  });

  it('asks for the whole credential when the matching query names no claims', () => {
    expect(service.requestedClaimPaths(query(), doctorCredential())).toBeNull();
  });

  it('returns the claim paths of the query that matches the credential type', () => {
    const other: DcqlQuery = {
      credentials: [
        { id: 'pid', format: 'dc+sd-jwt', meta: { vct_values: ['eu.europa.ec.eudi.pid.1'] }, claims: [{ path: ['birth_date'] }] },
        ...query([{ path: ['firstName'] }, { path: ['registrationNumber'] }]).credentials,
      ],
    };
    expect(service.requestedClaimPaths(other, doctorCredential())).toEqual([['firstName'], ['registrationNumber']]);
  });

  it('answers with the first claim set the credential can satisfy', () => {
    const q = query(
      [{ id: 'a', path: ['nationalId'] }, { id: 'b', path: ['firstName'] }, { id: 'c', path: ['registrationNumber'] }],
      { claim_sets: [['a'], ['b', 'c']] },
    );
    const withoutDni = doctorCredential({ firstName: 'Laura', registrationNumber: '2828' });
    expect(service.requestedClaimPaths(q, withoutDni)).toEqual([['firstName'], ['registrationNumber']]);
  });
});

describe('DisclosureSelectionService.filterPresentation', () => {
  it('keeps only the disclosures of the requested top-level claims', () => {
    const first = disclose('firstName', 'Laura');
    const dni = disclose('nationalId', '00001234Z');
    const email = disclose('email', 'laura@demo.invalid');
    const compact = sdJwt({ vct: VCT, _sd: [first.digest, dni.digest, email.digest] }, [first.encoded, dni.encoded, email.encoded]);

    const presented = service.filterPresentation(compact, [['firstName']]);

    expect(presentedClaimNames(presented)).toEqual(['firstName']);
    expect(presented.endsWith('~')).toBe(true);
    expect(presented.split('~')[0]).toBe(compact.split('~')[0]);
  });

  it('returns the credential unchanged when the whole credential was requested', () => {
    const first = disclose('firstName', 'Laura');
    const compact = sdJwt({ _sd: [first.digest] }, [first.encoded]);
    expect(service.filterPresentation(compact, null)).toBe(compact);
  });

  it('sends no disclosure at all when the requested claim is always visible', () => {
    const dni = disclose('nationalId', '00001234Z');
    const compact = sdJwt({ vct: VCT, country: 'ES', _sd: [dni.digest] }, [dni.encoded]);
    expect(presentedClaimNames(service.filterPresentation(compact, [['country']]))).toEqual([]);
  });

  it('walks nested objects, revealing only the requested branch', () => {
    const locality = disclose('locality', 'Madrid');
    const street = disclose('street', 'Calle Mayor 1');
    const address = disclose('address', { _sd: [locality.digest, street.digest] });
    const compact = sdJwt({ _sd: [address.digest] }, [address.encoded, locality.encoded, street.encoded]);

    expect(presentedClaimNames(service.filterPresentation(compact, [['address', 'locality']]))).toEqual(['address', 'locality']);
    expect(presentedClaimNames(service.filterPresentation(compact, [['address']]))).toEqual(['address', 'locality', 'street']);
  });

  it('reveals every array element for a wildcard path and one for an index', () => {
    const es = disclose(null, 'ES');
    const pt = disclose(null, 'PT');
    const nationalities = disclose('nationalities', [{ '...': es.digest }, { '...': pt.digest }]);
    const compact = sdJwt({ _sd: [nationalities.digest] }, [nationalities.encoded, es.encoded, pt.encoded]);

    expect(parser.split(service.filterPresentation(compact, [['nationalities', null]])).disclosures)
      .toEqual([nationalities.encoded, es.encoded, pt.encoded]);
    expect(parser.split(service.filterPresentation(compact, [['nationalities', 1]])).disclosures)
      .toEqual([nationalities.encoded, pt.encoded]);
  });
});
