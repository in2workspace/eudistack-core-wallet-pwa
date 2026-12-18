/// <reference types="node" />
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { CredentialDisplayService } from './credential-display.service';
import { IssuerMetadataCacheService } from './issuer-metadata-cache.service';
import { ThemeService } from './theme.service';
import { CredentialMetadata } from '../models/dto/CredentialIssuerMetadata';
import { VerifiableCredential } from '../models/verifiable-credential';
import { VerifiableCredentialSubjectDataNormalizer } from '../models/verifiable-credential-subject-data-normalizer';
import { getExtendedCredentialType, isValidCredentialType } from '../../shared/helpers/get-credential-type.helpers';

/**
 * Regression for the cards of LEARCredentialEmployee issued with older data models: v1 (snake_case mandatee),
 * v2 and v3. The fixtures are the samples kept in eudistack-platform-dev (dev-tools/schemas/sample), with the
 * personal data replaced. Each credential goes through the same normalisation as when the wallet loads it.
 */
const FIXTURES = join(__dirname, '../../testing/fixtures/lear-employee');

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES, name), 'utf-8')) as T;
}

function loadAsTheWalletDoes(version: string): VerifiableCredential {
  const credential = { ...fixture<VerifiableCredential>(`${version}.vc.json`), credentialFormat: 'JWT_VC' } as VerifiableCredential;
  const credType = getExtendedCredentialType(credential);
  if (isValidCredentialType(credType)) {
    credential.credentialSubject = new VerifiableCredentialSubjectDataNormalizer()
      .normalizeLearCredentialSubject(credential.credentialSubject, credType);
  }
  return credential;
}

function setup(cardFields: string[] | null = null): CredentialDisplayService {
  const metadata = fixture<CredentialMetadata>('metadata.json');
  TestBed.configureTestingModule({
    imports: [TranslateModule.forRoot()],
    providers: [
      CredentialDisplayService,
      { provide: IssuerMetadataCacheService, useValue: { findCredentialMetadata: jest.fn().mockResolvedValue(metadata) } },
      { provide: ThemeService, useValue: { cardFieldsFor: jest.fn().mockReturnValue(cardFields) } },
    ],
  });
  return TestBed.inject(CredentialDisplayService);
}

const EXPECTED_NAMES: Record<string, [string, string]> = {
  v1: ['Joe', 'DoeTest'],
  v2: ['tee', 'three-as-sign'],
  v3: ['mandatee-inn', 'mandator-altia'],
};

describe('CredentialDisplayService with older LEARCredentialEmployee versions', () => {
  afterEach(() => TestBed.resetTestingModule());

  for (const version of Object.keys(EXPECTED_NAMES)) {
    describe(version, () => {
      const [firstName, lastName] = EXPECTED_NAMES[version];

      it('shows the mandatee name and email on the card by default', async () => {
        const service = setup();

        const fields = await service.getCardFields(loadAsTheWalletDoes(version));

        expect(fields.map(f => f.value)).toEqual([firstName, lastName, 'mandatee@example.org']);
      });

      it('shows the claims a tenant configures for the type', async () => {
        const service = setup(['organization', 'firstName']);

        const fields = await service.getCardFields(loadAsTheWalletDoes(version));

        expect(fields.length).toBe(2);
        expect(fields[1].value).toBe(firstName);
        expect(fields[0].value).toBeTruthy();
      });

      it('shows the powers in the detail view', async () => {
        const service = setup();

        const sections = await service.getDetailSections(loadAsTheWalletDoes(version));
        const powers = sections.flatMap(s => s.fields).find(f => !!f.structured);

        expect(powers?.structured?.length).toBeGreaterThan(0);
      });
    });
  }
});
