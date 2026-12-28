/// <reference types="node" />
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CredentialDisplayService } from './credential-display.service';
import { IssuerMetadataCacheService } from './issuer-metadata-cache.service';
import { ThemeService } from './theme.service';
import { CredentialMetadata } from '../models/dto/CredentialIssuerMetadata';
import { VerifiableCredential } from '../models/verifiable-credential';

function buildCredential(overrides: Partial<VerifiableCredential> = {}): VerifiableCredential {
  return {
    '@context': ['https://www.w3.org/ns/credentials/v2'],
    id: 'urn:uuid:test-credential',
    type: ['VerifiableCredential', 'gx.labelcredential.w3c.2'],
    lifeCycleStatus: 'VALID',
    issuer: { id: 'did:key:issuer' },
    validFrom: '2026-01-01T00:00:00Z',
    validUntil: '2027-01-01T00:00:00Z',
    credentialSubject: {
      id: 'did:key:subject',
      'gx:labelLevel': 'P',
      'gx:engineVersion': '1.0',
      'gx:rulesVersion': '1.0',
      'gx:compliantCredentials': [],
      'gx:validatedCriteria': [],
    } as any,
    credentialStatus: {} as any,
    credentialFormat: 'JWT_VC',
    ...overrides,
  };
}

function buildLabelLevelMetadata(): CredentialMetadata {
  return {
    display: [{ name: 'Gaia-X Label Credential', locale: 'en' }],
    claims: [
      {
        path: ['credentialSubject', 'gx:labelLevel'],
        display: [{ name: 'Label Level', locale: 'en' }],
      },
      {
        path: ['credentialSubject', 'gx:engineVersion'],
        display: [{ name: 'Engine Version', locale: 'en' }],
      },
    ],
  };
}

/** Metadata whose claims are labelled with the last key of their path. */
function buildMetadata(...paths: string[][]): CredentialMetadata {
  return {
    display: [{ name: 'Test Credential', locale: 'en' }],
    claims: paths.map(path => ({ path, display: [{ name: path[path.length - 1], locale: 'en' }] })),
  };
}

const EMPTY_VALUES: [string, unknown][] = [
  ['undefined', undefined],
  ['null', null],
  ['an empty string', ''],
  ['a blank string', '   '],
  ['an empty list', []],
  ['a list with an empty element', ['']],
  ['a list with a null element', [null]],
  ['a list with an empty list and an empty object', [[], {}]],
  ['an object without properties', {}],
];

function setup(findCredentialMetadata: jest.Mock, cardFields: string[] | null = null) {
  TestBed.configureTestingModule({
    imports: [TranslateModule.forRoot()],
    providers: [
      CredentialDisplayService,
      { provide: IssuerMetadataCacheService, useValue: { findCredentialMetadata } },
      { provide: ThemeService, useValue: { cardFieldsFor: jest.fn().mockReturnValue(cardFields) } },
    ],
  });
  return TestBed.inject(CredentialDisplayService);
}

describe('CredentialDisplayService', () => {
  describe('resolveMetadata', () => {
    it('returns the issuer metadata when it has claims', async () => {
      const meta = buildLabelLevelMetadata();
      const findCredentialMetadata = jest.fn().mockResolvedValue(meta);
      const service = setup(findCredentialMetadata);

      const result = await service.resolveMetadata(buildCredential());

      expect(result).toBe(meta);
      expect(findCredentialMetadata).toHaveBeenCalledWith(
        'urn:uuid:test-credential',
        ['VerifiableCredential', 'gx.labelcredential.w3c.2'],
        'JWT_VC'
      );
    });

    it('returns the issuer metadata as-is even when claims is empty (display-only metadata)', async () => {
      const meta: CredentialMetadata = { display: [{ name: 'Display Only', locale: 'en' }], claims: [] };
      const findCredentialMetadata = jest.fn().mockResolvedValue(meta);
      const service = setup(findCredentialMetadata);

      const result = await service.resolveMetadata(buildCredential());

      expect(result).toBe(meta);
    });

    it('returns null when the issuer metadata cache has nothing for this credential', async () => {
      const findCredentialMetadata = jest.fn().mockResolvedValue(null);
      const service = setup(findCredentialMetadata);

      const result = await service.resolveMetadata(buildCredential());

      expect(result).toBeNull();
    });
  });

  describe('buildFieldsFromClaims', () => {
    it('renders the claim value as published by the issuer', () => {
      const service = setup(jest.fn());
      const credential = buildCredential();

      const fields = service.buildFieldsFromClaims(credential.credentialSubject, buildLabelLevelMetadata());

      expect(fields).toContainEqual({ label: 'Label Level', value: 'P' });
    });

    it('renders every scalar claim of the metadata', () => {
      const service = setup(jest.fn());
      const credential = buildCredential();

      const fields = service.buildFieldsFromClaims(credential.credentialSubject, buildLabelLevelMetadata());

      expect(fields).toContainEqual({ label: 'Engine Version', value: '1.0' });
    });
  });

  describe('power translation', () => {
    const POWERS_ES = {
      'vc-fields': { power: { onboarding: 'Alta', productoffering: 'Oferta de producto', execute: 'Ejecutar', create: 'Crear' } },
    };
    const POWERS_CA = {
      'vc-fields': { power: { onboarding: 'Alta', productoffering: 'Oferta de producte', execute: 'Executar', create: 'Crear' } },
    };

    function buildPowersMetadata(): CredentialMetadata {
      return {
        display: [{ name: 'Employee', locale: 'en' }],
        claims: [{ path: ['mandate', 'power'], display: [{ name: 'Powers', locale: 'en' }] }],
      };
    }

    function buildSubject(power: unknown[]): any {
      return { mandate: { power } };
    }

    function setupWithLanguage(lang: string) {
      const service = setup(jest.fn());
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('es', POWERS_ES);
      translate.setTranslation('ca', POWERS_CA);
      translate.use(lang);
      return service;
    }

    it('translates the power function and actions to the active language', () => {
      const service = setupWithLanguage('es');
      const subject = buildSubject([{ function: 'Onboarding', domain: 'DOME', action: ['Execute', 'Create'] }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured).toEqual([
        { label: 'Alta (DOME)', value: 'Ejecutar, Crear', values: ['Ejecutar', 'Crear'] },
      ]);
    });

    it('follows the language selected in the wallet', () => {
      const service = setupWithLanguage('ca');
      const subject = buildSubject([{ function: 'ProductOffering', domain: 'DOME', action: ['Execute'] }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured?.[0].label).toBe('Oferta de producte (DOME)');
    });

    it('matches the translation key regardless of the casing issued', () => {
      const service = setupWithLanguage('es');
      const subject = buildSubject([{ function: 'PRODUCTOFFERING', domain: 'DOME', action: 'execute' }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured?.[0]).toEqual({
        label: 'Oferta de producto (DOME)',
        value: 'Ejecutar',
        values: ['Ejecutar'],
      });
    });

    it('keeps unknown functions and actions as issued', () => {
      const service = setupWithLanguage('es');
      const subject = buildSubject([{ function: 'Billing', domain: 'DOME', action: ['Execute', 'Archive'] }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured?.[0]).toEqual({
        label: 'Billing (DOME)',
        value: 'Ejecutar, Archive',
        values: ['Ejecutar', 'Archive'],
      });
    });

    it('never translates the domain', () => {
      const service = setupWithLanguage('es');
      const subject = buildSubject([{ function: 'Onboarding', domain: 'Create', action: ['Execute'] }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured?.[0].label).toBe('Alta (Create)');
    });

    it('shows the powers as issued when the language has no translations', () => {
      const service = setup(jest.fn());
      TestBed.inject(TranslateService).use('fr');
      const subject = buildSubject([{ function: 'Onboarding', domain: 'DOME', action: ['Execute'] }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured?.[0].label).toBe('Onboarding (DOME)');
    });

    it('renders a power without actions as an empty action list entry', () => {
      const service = setupWithLanguage('es');
      const subject = buildSubject([{ function: 'Onboarding', domain: 'DOME' }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured?.[0]).toEqual({ label: 'Alta (DOME)', value: '', values: [''] });
    });

    it('translates the powers in the detail sections as well', () => {
      const service = setupWithLanguage('es');
      const subject = buildSubject([{ function: 'Onboarding', domain: 'DOME', action: ['Create'] }]);

      const sections = service.createSectionsFromClaims(subject, buildPowersMetadata());

      expect(sections[0].fields[0].structured?.[0].values).toEqual(['Crear']);
    });

    it('keeps the generic rendering for objects that are not powers', () => {
      const service = setupWithLanguage('es');
      const subject = buildSubject([{ type: 'x', name: 'Alice', role: 'Admin' }]);

      const [field] = service.buildFieldsFromClaims(subject, buildPowersMetadata());

      expect(field.structured).toEqual([{
        label: 'Name',
        value: 'Alice — Admin',
        entries: [
          { label: 'Type', value: 'x' },
          { label: 'Name', value: 'Alice' },
          { label: 'Role', value: 'Admin' },
        ],
      }]);
    });

    it('describes each compliant credential of a label with its id, type and digest, without the namespace', () => {
      const service = setupWithLanguage('en');
      const meta = { claims: [{ path: ['credentialSubject', 'gx:compliantCredentials'], display: [] }] } as any;
      const subject = {
        'gx:compliantCredentials': [
          { 'gx:digestSRI': 'sha256-a', type: 'gx:DataProtection', id: 'urn:criteria:dp-1' },
          { id: 'urn:criteria:dp-2', type: '', 'gx:digestSRI': 'sha256-b' },
        ],
      };

      const [section] = service.createSectionsFromClaims(subject, meta);

      expect(section.fields[0].structured?.map(item => item.entries)).toEqual([
        [
          { label: 'ID', value: 'urn:criteria:dp-1' },
          { label: 'Type', value: 'gx:DataProtection' },
          { label: 'Digest SRI', value: 'sha256-a' },
        ],
        [
          { label: 'ID', value: 'urn:criteria:dp-2' },
          { label: 'Digest SRI', value: 'sha256-b' },
        ],
      ]);
    });

    it('shows an empty list of objects as an empty field, without object entries', () => {
      const service = setupWithLanguage('en');
      const meta = { claims: [{ path: ['credentialSubject', 'gx:compliantCredentials'], display: [] }] } as any;
      const subject = { 'gx:compliantCredentials': [] };

      const [section] = service.createSectionsFromClaims(subject, meta);

      expect(section.fields).toEqual([{ label: 'gx:compliantCredentials', value: '', empty: true }]);
      expect(service.buildFieldsFromClaims(subject, meta)).toEqual([]);
    });
  });

  describe('power translation keys', () => {
    const ISSUED_FUNCTIONS = ['Onboarding', 'Certification', 'ProductOffering', 'System'];
    const ISSUED_ACTIONS = ['Execute', 'Create', 'Update', 'Delete', 'Attest', 'Upload', 'Administration'];

    it.each(['en', 'es', 'ca'])('%s bundle has a translation for every power function and action', (lang) => {
      const bundle = JSON.parse(readFileSync(join(__dirname, `../../../assets/i18n/${lang}.json`), 'utf-8'));

      const missing = [...ISSUED_FUNCTIONS, ...ISSUED_ACTIONS]
        .filter(value => !bundle['vc-fields']?.power?.[value.toLowerCase()]);

      expect(missing).toEqual([]);
    });
  });

  describe('getCardFields', () => {
    it('summarises the scalar claims in metadata order', async () => {
      const findCredentialMetadata = jest.fn().mockResolvedValue(buildLabelLevelMetadata());
      const service = setup(findCredentialMetadata);

      const fields = await service.getCardFields(buildCredential());

      expect(fields).toEqual([
        { label: 'Label Level', value: 'P' },
        { label: 'Engine Version', value: '1.0' },
      ]);
    });

    it('shows the claims the tenant configures, in the configured order', async () => {
      const service = setup(jest.fn().mockResolvedValue(buildLabelLevelMetadata()), ['gx:engineVersion', 'gx:labelLevel']);

      const fields = await service.getCardFields(buildCredential());

      expect(fields).toEqual([
        { label: 'Engine Version', value: '1.0' },
        { label: 'Label Level', value: 'P' },
      ]);
    });

    it('skips a configured claim the credential does not have', async () => {
      const service = setup(jest.fn().mockResolvedValue(buildLabelLevelMetadata()), ['unknown', 'gx:labelLevel']);

      const fields = await service.getCardFields(buildCredential());

      expect(fields).toEqual([{ label: 'Label Level', value: 'P' }]);
    });

    it('falls back to the first claims when no configured claim exists in the credential', async () => {
      const service = setup(jest.fn().mockResolvedValue(buildLabelLevelMetadata()), ['unknown']);

      const fields = await service.getCardFields(buildCredential());

      expect(fields).toEqual([
        { label: 'Label Level', value: 'P' },
        { label: 'Engine Version', value: '1.0' },
      ]);
    });

    it('returns an empty array when there is no resolvable metadata', async () => {
      const findCredentialMetadata = jest.fn().mockResolvedValue(null);
      const service = setup(findCredentialMetadata);

      const fields = await service.getCardFields(buildCredential());

      expect(fields).toEqual([]);
    });

    it('returns an empty array for display-only metadata (no claims)', async () => {
      const findCredentialMetadata = jest.fn().mockResolvedValue({ display: [{ name: 'Display Only', locale: 'en' }], claims: [] });
      const service = setup(findCredentialMetadata);

      const fields = await service.getCardFields(buildCredential());

      expect(fields).toEqual([]);
    });

    it('skips the empty claims and takes the next ones with a value', async () => {
      const meta = buildMetadata(['blank'], ['emptyList'], ['nullList'], ['missing'], ['givenName']);
      const service = setup(jest.fn().mockResolvedValue(meta));
      const credentialSubject = { blank: '   ', emptyList: [], nullList: [null], givenName: 'Ana' } as any;

      const fields = await service.getCardFields(buildCredential({ credentialSubject }));

      expect(fields).toEqual([{ label: 'givenName', value: 'Ana' }]);
    });

    it('leaves out a configured card claim that has no data', async () => {
      const meta = buildMetadata(['speciality'], ['givenName']);
      const service = setup(jest.fn().mockResolvedValue(meta), ['speciality', 'givenName']);
      const credentialSubject = { speciality: ['  '], givenName: 'Ana' } as any;

      const fields = await service.getCardFields(buildCredential({ credentialSubject }));

      expect(fields).toEqual([{ label: 'givenName', value: 'Ana' }]);
    });
  });

  describe('buildFieldsFromClaims with empty claims', () => {
    it.each(EMPTY_VALUES)('leaves out a claim whose value is %s', (_description, value) => {
      const service = setup(jest.fn());

      const fields = service.buildFieldsFromClaims({ speciality: value }, buildMetadata(['speciality']));

      expect(fields).toEqual([]);
    });
  });

  describe('getDetailSections', () => {
    it.each([
      ['no metadata', null],
      ['metadata without claims', buildMetadata()],
    ])('returns no sections for %s', async (_description, meta) => {
      const service = setup(jest.fn().mockResolvedValue(meta));

      const sections = await service.getDetailSections(buildCredential());

      expect(sections).toEqual([]);
    });
  });

  describe('createSectionsFromClaims', () => {
    it('groups the claim values as published by the issuer', () => {
      const service = setup(jest.fn());
      const credential = buildCredential();

      const sections = service.createSectionsFromClaims(credential.credentialSubject, buildLabelLevelMetadata());

      const allFields = sections.flatMap(s => s.fields);
      expect(allFields).toContainEqual({ label: 'Label Level', value: 'P' });
    });

    it.each(EMPTY_VALUES)('flags a claim as empty when its value is %s', (_description, value) => {
      const service = setup(jest.fn());

      const sections = service.createSectionsFromClaims({ speciality: value }, buildMetadata(['speciality']));

      expect(sections).toEqual([
        { section: 'General', fields: [{ label: 'speciality', value: '', empty: true }] },
      ]);
    });

    it('flags as empty a declared claim that the attestation does not carry', () => {
      const service = setup(jest.fn());

      const sections = service.createSectionsFromClaims({}, buildMetadata(['speciality']));

      expect(sections[0].fields).toEqual([{ label: 'speciality', value: '', empty: true }]);
    });

    it.each<[string, unknown, string]>([
      ['false', false, 'false'],
      ['zero', 0, '0'],
      ['a text', 'Cardiology', 'Cardiology'],
      ['a list with a value', ['Cardiology'], 'Cardiology'],
      ['a list with a value and an empty element', ['Cardiology', ''], 'Cardiology, '],
      ['a list holding false', [false], 'false'],
      ['an object with properties', { code: '1' }, '{"code":"1"}'],
    ])('shows %s as before, without the empty flag', (_description, value, expected) => {
      const service = setup(jest.fn());

      const sections = service.createSectionsFromClaims({ speciality: value }, buildMetadata(['speciality']));

      expect(sections[0].fields).toEqual([{ label: 'speciality', value: expected }]);
    });

    it('keeps the labels and the order of the metadata around an empty claim', () => {
      const service = setup(jest.fn());
      const subject = { medical_board: 'Barcelona', givenName: 'Ana', medical_speciality: [] };
      const meta = buildMetadata(['givenName'], ['medical_speciality'], ['medical_board']);

      const sections = service.createSectionsFromClaims(subject, meta);

      expect(sections[0].fields).toEqual([
        { label: 'givenName', value: 'Ana' },
        { label: 'medical_speciality', value: '', empty: true },
        { label: 'medical_board', value: 'Barcelona' },
      ]);
    });

    it('keeps a section whose claims are all empty', () => {
      const service = setup(jest.fn());
      const meta = buildMetadata(['mandate', 'mandator', 'email'], ['mandate', 'mandator', 'country']);

      const sections = service.createSectionsFromClaims({}, meta);

      expect(sections).toEqual([
        {
          section: 'Mandator',
          fields: [
            { label: 'email', value: '', empty: true },
            { label: 'country', value: '', empty: true },
          ],
        },
      ]);
    });

    it.each([
      ['an empty', { mandate: { power: [] } }],
      ['a missing', { mandate: {} }],
    ])('shows %s power list as an empty field of its parent section', (_description, subject) => {
      const service = setup(jest.fn());

      const sections = service.createSectionsFromClaims(subject, buildMetadata(['mandate', 'power']));

      expect(sections).toEqual([
        { section: 'Mandate', fields: [{ label: 'power', value: '', empty: true }] },
      ]);
    });

    it('only changes the empty claims of an employee attestation, powers included', () => {
      const service = setup(jest.fn());
      const subject = {
        mandate: {
          mandatee: { firstName: 'Ana' },
          power: [{ function: 'Onboarding', domain: 'DOME', action: ['Execute'] }],
        },
      };
      const meta = buildMetadata(
        ['mandate', 'mandatee', 'firstName'],
        ['mandate', 'mandatee', 'employeeId'],
        ['mandate', 'power'],
      );

      const sections = service.createSectionsFromClaims(subject, meta);

      expect(sections).toEqual([
        {
          section: 'Mandatee',
          fields: [
            { label: 'firstName', value: 'Ana' },
            { label: 'employeeId', value: '', empty: true },
          ],
        },
        {
          section: 'power',
          fields: [{
            label: 'power',
            value: '',
            structured: [{ label: 'Onboarding (DOME)', value: 'Execute', values: ['Execute'] }],
          }],
        },
      ]);
    });
  });

  describe('empty value translation', () => {
    it.each([
      ['es', 'No consta'],
      ['ca', 'No consta'],
      ['en', 'Not provided'],
    ])('%s bundle words an empty claim as "%s"', (lang, expected) => {
      const bundle = JSON.parse(readFileSync(join(__dirname, `../../../assets/i18n/${lang}.json`), 'utf-8'));

      expect(bundle.confirmation?.offer?.['not-stated']).toBe(expected);
    });
  });

  describe('getDisplayName', () => {
    it('resolves the display name from issuer metadata', async () => {
      const findCredentialMetadata = jest.fn().mockResolvedValue(buildLabelLevelMetadata());
      const service = setup(findCredentialMetadata);

      const name = await service.getDisplayName(buildCredential());

      expect(name).toBe('Gaia-X Label Credential');
    });

    it('falls back to the credential type when there is no metadata', async () => {
      const findCredentialMetadata = jest.fn().mockResolvedValue(null);
      const service = setup(findCredentialMetadata);

      const name = await service.getDisplayName(buildCredential());

      expect(name).toBe('gx.labelcredential.w3c.2');
    });

    it('resolves the display name from display-only metadata (no claims)', async () => {
      const findCredentialMetadata = jest.fn().mockResolvedValue({ display: [{ name: 'Display Only', locale: 'en' }], claims: [] });
      const service = setup(findCredentialMetadata);

      const name = await service.getDisplayName(buildCredential());

      expect(name).toBe('Display Only');
    });
  });
});
