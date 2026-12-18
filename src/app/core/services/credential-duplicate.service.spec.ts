import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { CredentialDuplicateService } from './credential-duplicate.service';
import { WalletService } from './wallet.service';
import { CredentialParserService } from '../utils/credential-parser.util';
import { CredentialCacheService } from '../../shared/services/credential-cache.service';
import { FinalizeIssuancePayload } from '../models/FinalizeIssuancePayload';
import { VerifiableCredential } from '../models/verifiable-credential';

const vc = (specialty: string): VerifiableCredential => ({
  '@context': [],
  id: 'urn:uuid:1',
  type: ['VerifiableCredential', 'urn:es.cgcom:doctorid:1'],
  lifeCycleStatus: 'VALID',
  issuer: { id: 'did:elsi:issuer-1' },
  validFrom: '',
  validUntil: '',
  credentialSubject: { firstName: 'Ada', specialty } as never,
  credentialStatus: { id: '', type: '', statusPurpose: '', statusListIndex: '', statusListCredential: '' },
});

const payload = (statusCode = 200, credentials: { credential: string }[] = [{ credential: 'raw' }]) => ({
  format: 'dc+sd-jwt',
  credentialResponseWithStatus: { statusCode, credentialResponse: { credentials } },
}) as unknown as FinalizeIssuancePayload;

describe('CredentialDuplicateService', () => {
  let service: CredentialDuplicateService;
  let parseRawCredential: jest.Mock;
  let loadCredentialsForPresentation: jest.Mock;
  let status: jest.Mock;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    parseRawCredential = jest.fn().mockReturnValue(vc('Cardiology'));
    loadCredentialsForPresentation = jest.fn().mockReturnValue(of([vc('Cardiology')]));
    status = jest.fn().mockReturnValue('loaded');
    TestBed.configureTestingModule({
      providers: [
        { provide: CredentialParserService, useValue: { parseRawCredential } },
        { provide: WalletService, useValue: { loadCredentialsForPresentation } },
        { provide: CredentialCacheService, useValue: { status } },
      ],
    });
    service = TestBed.inject(CredentialDuplicateService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('decodes the received credential with its format and finds the copy of the session', async () => {
    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(true);
    expect(parseRawCredential).toHaveBeenCalledWith('raw', 'dc+sd-jwt');
  });

  it('is false when the wallet has no equal copy', async () => {
    loadCredentialsForPresentation.mockReturnValue(of([vc('Surgery')]));

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(false);
  });

  it('is false when the equal copy is revoked, so a new one can replace it', async () => {
    loadCredentialsForPresentation.mockReturnValue(of([{ ...vc('Cardiology'), lifeCycleStatus: 'REVOKED' }]));

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(false);
  });

  it('is false when the equal copy is expired, by status or by date', async () => {
    loadCredentialsForPresentation.mockReturnValue(of([
      { ...vc('Cardiology'), lifeCycleStatus: 'EXPIRED' },
      { ...vc('Cardiology'), validUntil: '2000-01-01T00:00:00Z' },
    ]));

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(false);
  });

  it('is true when one of several equal copies is still valid', async () => {
    loadCredentialsForPresentation.mockReturnValue(of([
      { ...vc('Cardiology'), lifeCycleStatus: 'REVOKED' },
      vc('Cardiology'),
    ]));

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(true);
  });

  it('is false for an empty wallet', async () => {
    loadCredentialsForPresentation.mockReturnValue(of([]));

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(false);
  });

  it('does not check a deferred (202) response', async () => {
    expect(await firstValueFrom(service.isDuplicate(payload(202, [])))).toBe(false);
    expect(loadCredentialsForPresentation).not.toHaveBeenCalled();
  });

  it('is false when the credentials cannot be loaded, so the issuance goes on', async () => {
    status.mockReturnValue('error');

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(false);
  });

  it('is false when loading throws, and logs no credential data', async () => {
    loadCredentialsForPresentation.mockReturnValue(throwError(() => new Error('boom')));

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(false);
    expect(JSON.stringify((console.error as jest.Mock).mock.calls)).not.toContain('Ada');
  });

  it('is false when the received credential cannot be decoded', async () => {
    parseRawCredential.mockImplementation(() => { throw new Error('bad'); });

    expect(await firstValueFrom(service.isDuplicate(payload()))).toBe(false);
  });
});
