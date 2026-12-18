import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import * as pako from 'pako';
import { CredentialVerificationService, STATUS_LIST_MAX_INFLATED_BYTES } from './credential-verification.service';
import { VerifiableCredential } from '../models/verifiable-credential';
import { IssuerSignatureService } from './issuer-signature.service';

describe('CredentialVerificationService', () => {
  let service: CredentialVerificationService;
  let httpTestingController: HttpTestingController;
  let issuerSignature: { verifyCredential: jest.Mock; verifyStatusList: jest.Mock };

  const STATUS_LIST_URL = 'https://issuer.example.com/status-list/1';

  function buildCredential(overrides: any = {}): VerifiableCredential {
    return {
      '@context': [],
      id: 'vc-1',
      lifeCycleStatus: 'VALID',
      issuer: { id: 'issuer-1' },
      validFrom: '2026-01-01T00:00:00.000Z',
      validUntil: '2030-01-01T00:00:00.000Z',
      credentialSubject: {} as any,
      credentialStatus: {
        id: 'status-1',
        type: 'BitstringStatusListEntry',
        statusPurpose: 'revocation',
        statusListIndex: '0',
        statusListCredential: STATUS_LIST_URL,
      },
      ...overrides,
    };
  }

  // btoa/atob-based base64url encoding — avoids relying on Node's Buffer, which
  // isn't typed in this browser-targeted tsconfig.
  function bytesToBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function jsonToBase64Url(value: unknown): string {
    const json = JSON.stringify(value);
    const bytes = new Uint8Array(json.length);
    for (let i = 0; i < json.length; i++) {
      bytes[i] = json.charCodeAt(i);
    }
    return bytesToBase64Url(bytes);
  }

  // Builds a minimal SD-JWT-shaped status list JWT carrying a single-byte
  // bitstring, with bit 0 (the only index used by these tests) set or unset.
  function buildStatusListJwt(bitSet: boolean): string {
    const rawBytes = new Uint8Array([bitSet ? 0x80 : 0x00]);
    const compressed = pako.deflate(rawBytes);
    const encodedList = 'u' + bytesToBase64Url(compressed);
    const payload = { vc: { credentialSubject: { encodedList } } };
    return `${jsonToBase64Url({ alg: 'none' })}.${jsonToBase64Url(payload)}.`;
  }

  beforeEach(() => {
    issuerSignature = {
      verifyCredential: jest.fn().mockResolvedValue({ status: 'trusted' }),
      verifyStatusList: jest.fn().mockResolvedValue(true),
    };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        CredentialVerificationService,
        { provide: IssuerSignatureService, useValue: issuerSignature },
      ],
    });
    service = TestBed.inject(CredentialVerificationService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  describe('isRevoked', () => {
    it('should return "not-revoked" when the status list confirms the bit is unset', async () => {
      // Arrange
      const credential = buildCredential();

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildStatusListJwt(false));
      const result = await resultPromise;

      // Assert
      expect(result).toBe('not-revoked');
    });

    it('should return "revoked" when the status list confirms the bit is set', async () => {
      // Arrange
      const credential = buildCredential();

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildStatusListJwt(true));
      const result = await resultPromise;

      // Assert
      expect(result).toBe('revoked');
    });

    it('should return "unknown" when the status list does not answer in time', async () => {
      // Arrange — a short timeout, so the test does not wait the real 10 seconds
      (service as unknown as { statusListTimeoutMs: number }).statusListTimeoutMs = 20;
      const credential = buildCredential({ lifeCycleStatus: 'VALID' });

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL);
      const result = await resultPromise;

      // Assert — a status list that never answers must not hold the check for ever, nor read as "not revoked"
      expect(result).toBe('unknown');
    });

    it('should return "unknown", never "not-revoked", when the status list request fails', async () => {
      // Arrange
      const credential = buildCredential({ lifeCycleStatus: 'VALID' });

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController
        .expectOne(STATUS_LIST_URL)
        .flush('unavailable', { status: 503, statusText: 'Service Unavailable' });
      const result = await resultPromise;

      // Assert — fail-open regression guard: a network/backend error must never
      // be reported as a confirmed "not-revoked" result.
      expect(result).toBe('unknown');
      expect(result).not.toBe('not-revoked');
    });

    it('should return "unknown", never "not-revoked", when the response body is not a parseable JWT', async () => {
      // Arrange
      const credential = buildCredential();

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush('this is not a jwt');
      const result = await resultPromise;

      // Assert — a 200 response with unparseable content is uncertainty too, not
      // a confirmed "not revoked" answer.
      expect(result).toBe('unknown');
      expect(result).not.toBe('not-revoked');
    });

    it('should return "unknown", never "not-revoked", when statusListIndex is not numeric', async () => {
      // Arrange
      const credential = buildCredential({
        credentialStatus: {
          id: 'status-1',
          type: 'BitstringStatusListEntry',
          statusPurpose: 'revocation',
          statusListIndex: 'not-a-number',
          statusListCredential: STATUS_LIST_URL,
        },
      });

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildStatusListJwt(false));
      const result = await resultPromise;

      // Assert
      expect(result).toBe('unknown');
      expect(result).not.toBe('not-revoked');
    });

    it('should return "revoked" when the response is unparseable but the credential was already known REVOKED locally', async () => {
      // Arrange
      const credential = buildCredential({ lifeCycleStatus: 'REVOKED' });

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush('this is not a jwt');
      const result = await resultPromise;

      // Assert
      expect(result).toBe('revoked');
    });

    it('should return "revoked" when the request fails but the credential was already known REVOKED locally', async () => {
      // Arrange
      const credential = buildCredential({ lifeCycleStatus: 'REVOKED' });

      // Act
      const resultPromise = service.isRevoked(credential);
      httpTestingController
        .expectOne(STATUS_LIST_URL)
        .flush('unavailable', { status: 500, statusText: 'Server Error' });
      const result = await resultPromise;

      // Assert
      expect(result).toBe('revoked');
    });

    it('should fall back to the local lifeCycleStatus without an HTTP call when there is no status list', async () => {
      // Arrange
      const credential = buildCredential({ credentialStatus: undefined, lifeCycleStatus: 'REVOKED' });

      // Act
      const result = await service.isRevoked(credential);

      // Assert
      expect(result).toBe('revoked');
      httpTestingController.expectNone(STATUS_LIST_URL);
    });
  });

  describe('runCheck("status")', () => {
    it('should return a "passed" check when the credential is not revoked', async () => {
      // Arrange
      const credential = buildCredential();

      // Act
      const resultPromise = service.runCheck('status', credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildStatusListJwt(false));
      const result = await resultPromise;

      // Assert
      expect(result).toEqual({ key: 'status', status: 'passed' });
    });

    it('should return a "failed" check with the revoked detail when the credential is revoked', async () => {
      // Arrange
      const credential = buildCredential();

      // Act
      const resultPromise = service.runCheck('status', credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildStatusListJwt(true));
      const result = await resultPromise;

      // Assert
      expect(result).toEqual({ key: 'status', status: 'failed', detail: 'verification.detail-revoked' });
    });

    it('should return an "error" check, never "passed", when the status list request fails', async () => {
      // Arrange
      const credential = buildCredential();

      // Act
      const resultPromise = service.runCheck('status', credential);
      httpTestingController
        .expectOne(STATUS_LIST_URL)
        .flush('unavailable', { status: 500, statusText: 'Server Error' });
      const result = await resultPromise;

      // Assert — the regression this Story fixes: a network failure must surface
      // as an explicit "could not verify" state, never as a silent "passed".
      expect(result.status).toBe('error');
      expect(result.status).not.toBe('passed');
      expect(result.detail).toBe('verification.detail-check-error');
    });

    it('reports a credential without status list as not checked, never "passed"', async () => {
      // Arrange
      const credential = buildCredential({ credentialStatus: undefined, lifeCycleStatus: 'VALID' });

      // Act
      const result = await service.runCheck('status', credential);

      // Assert
      expect(result).toEqual({ key: 'status', status: 'error', detail: 'verification.detail-no-status-list' });
      httpTestingController.expectNone(STATUS_LIST_URL);
    });
  });

  describe('status list signature', () => {
    it('does not trust a status list that is not signed by the issuer of the credential', async () => {
      issuerSignature.verifyStatusList.mockResolvedValue(false);
      const credential = buildCredential();

      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildStatusListJwt(false));

      await expect(resultPromise).resolves.toBe('unknown');
      expect(issuerSignature.verifyStatusList).toHaveBeenCalledWith(expect.any(String), credential, STATUS_LIST_URL);
    });

    it('answers "unknown" when the index is past the end of a W3C bitstring', async () => {
      const resultPromise = service.isRevoked(buildCredential({
        credentialStatus: { ...buildCredential().credentialStatus, statusListIndex: '64' },
      }));
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildStatusListJwt(false));

      await expect(resultPromise).resolves.toBe('unknown');
    });
  });

  describe('getCheckKeys', () => {
    it('declares the four checks in display order', () => {
      expect(service.getCheckKeys()).toEqual(['issuer', 'issuance', 'expiration', 'status']);
    });
  });

  describe('runCheck("issuer")', () => {
    it('passes with the organization, falling back to the issuer id as detail', async () => {
      await expect(
        service.runCheck('issuer', buildCredential({ issuer: { id: 'did:key:abc', organization: 'CGCOM' } }))
      ).resolves.toEqual({ key: 'issuer', status: 'passed', detail: 'CGCOM' });

      await expect(
        service.runCheck('issuer', buildCredential({ issuer: { id: 'did:key:abc' } }))
      ).resolves.toEqual({ key: 'issuer', status: 'passed', detail: 'did:key:abc' });
    });

    it('does not pass an issuer whose signature is forged, untrusted or cannot be checked', async () => {
      issuerSignature.verifyCredential.mockResolvedValueOnce({ status: 'invalid' });
      await expect(service.runCheck('issuer', buildCredential())).resolves.toEqual(
        { key: 'issuer', status: 'failed', detail: 'verification.detail-signature-invalid' });

      issuerSignature.verifyCredential.mockResolvedValueOnce({ status: 'untrusted' });
      await expect(service.runCheck('issuer', buildCredential())).resolves.toEqual(
        { key: 'issuer', status: 'error', detail: 'verification.detail-issuer-untrusted' });

      issuerSignature.verifyCredential.mockResolvedValueOnce({ status: 'unverifiable' });
      await expect(service.runCheck('issuer', buildCredential())).resolves.toEqual(
        { key: 'issuer', status: 'error', detail: 'verification.detail-signature-unverifiable' });
    });

    it('fails when the issuer is absent or identifies nothing', async () => {
      await expect(
        service.runCheck('issuer', buildCredential({ issuer: undefined }))
      ).resolves.toEqual({ key: 'issuer', status: 'failed' });

      await expect(
        service.runCheck('issuer', buildCredential({ issuer: { id: '' } }))
      ).resolves.toEqual({ key: 'issuer', status: 'failed' });
    });
  });

  describe('runCheck("issuance")', () => {
    it('passes a credential already issued and reports the date', async () => {
      await expect(
        service.runCheck('issuance', buildCredential({ validFrom: '2026-01-02T00:00:00.000Z' }))
      ).resolves.toEqual({ key: 'issuance', status: 'passed', detail: '02/01/2026' });
    });

    it('fails a validFrom that is missing, unparseable or still in the future', async () => {
      await expect(
        service.runCheck('issuance', buildCredential({ validFrom: '' }))
      ).resolves.toEqual({ key: 'issuance', status: 'failed' });

      await expect(
        service.runCheck('issuance', buildCredential({ validFrom: 'not-a-date' }))
      ).resolves.toEqual({ key: 'issuance', status: 'failed' });

      const future = await service.runCheck(
        'issuance',
        buildCredential({ validFrom: '2099-01-01T00:00:00.000Z' })
      );
      expect(future.status).toBe('failed');
    });
  });

  describe('runCheck("expiration")', () => {
    it('passes a credential that has not expired and reports the date', async () => {
      await expect(
        service.runCheck('expiration', buildCredential({ validUntil: '2030-03-15T00:00:00.000Z' }))
      ).resolves.toEqual({ key: 'expiration', status: 'passed', detail: '15/03/2030' });
    });

    it('fails an expired credential and an unparseable validUntil', async () => {
      const expired = await service.runCheck(
        'expiration',
        buildCredential({ validUntil: '2020-01-01T00:00:00.000Z' })
      );
      expect(expired).toEqual({ key: 'expiration', status: 'failed', detail: '01/01/2020' });

      await expect(
        service.runCheck('expiration', buildCredential({ validUntil: 'not-a-date' }))
      ).resolves.toEqual({ key: 'expiration', status: 'failed' });
    });
  });
  describe('IETF Token Status List', () => {
    // Statuses are packed from the least significant bit of each byte. The draft's 1-bit example:
    // statuses 1,0,0,1,1,1,0,1 for indexes 0..7 are the byte 0xB9.
    function buildTokenStatusListJwt(bytes: number[], bits: number): string {
      const lst = bytesToBase64Url(pako.deflate(new Uint8Array(bytes)));
      const payload = { status_list: { bits, lst } };
      return `${jsonToBase64Url({ alg: 'none' })}.${jsonToBase64Url(payload)}.`;
    }

    async function statusAt(index: number, bytes: number[], bits: number) {
      const credential = buildCredential({
        credentialStatus: { id: 's', type: 'TokenStatusList', statusPurpose: 'revocation', statusListIndex: String(index), statusListCredential: STATUS_LIST_URL },
      });
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(buildTokenStatusListJwt(bytes, bits));
      return resultPromise;
    }

    it.each([
      // 2 and 5 are the indexes where reading from the most significant bit gives the opposite answer.
      [0, 'revoked'],
      [2, 'not-revoked'],
      [5, 'revoked'],
      [6, 'not-revoked'],
    ])('reads 1-bit status %i from the least significant bit first (%s)', async (index, expected) => {
      await expect(statusAt(index, [0xb9], 1)).resolves.toBe(expected);
    });

    it('reads 2-bit statuses the same way, and treats "suspended" (2) as revoked', async () => {
      // index 0 = 0 (valid), index 1 = 2 (suspended): 0b0000_1000
      await expect(statusAt(0, [0x08], 2)).resolves.toBe('not-revoked');
      await expect(statusAt(1, [0x08], 2)).resolves.toBe('revoked');
    });

    it('answers "unknown" for an index past the end of the list, never "not revoked"', async () => {
      await expect(statusAt(8, [0x00], 1)).resolves.toBe('unknown');
    });

    it('answers "unknown" for an unsupported status size', async () => {
      await expect(statusAt(0, [0xff], 3)).resolves.toBe('unknown');
    });
  });
  describe('status list decompression limit', () => {
    function jwtWithEncodedList(compressed: Uint8Array): string {
      const payload = { vc: { credentialSubject: { encodedList: 'u' + bytesToBase64Url(compressed) } } };
      return `${jsonToBase64Url({ alg: 'none' })}.${jsonToBase64Url(payload)}.`;
    }

    // A few KB of deflate that inflate to just over the cap: a small decompression bomb.
    const bomb = pako.deflate(new Uint8Array(STATUS_LIST_MAX_INFLATED_BYTES + 1));

    it('answers "unknown" for a W3C bitstring that inflates past the cap, never "not revoked"', async () => {
      const resultPromise = service.isRevoked(buildCredential());
      httpTestingController.expectOne(STATUS_LIST_URL).flush(jwtWithEncodedList(bomb));
      await expect(resultPromise).resolves.toBe('unknown');
    });

    it('answers "unknown" for a token status list that inflates past the cap', async () => {
      const credential = buildCredential({
        credentialStatus: { id: 's', type: 'TokenStatusList', statusPurpose: 'revocation', statusListIndex: '0', statusListCredential: STATUS_LIST_URL },
      });
      const payload = { status_list: { bits: 1, lst: bytesToBase64Url(bomb) } };
      const resultPromise = service.isRevoked(credential);
      httpTestingController.expectOne(STATUS_LIST_URL).flush(`${jsonToBase64Url({ alg: 'none' })}.${jsonToBase64Url(payload)}.`);
      await expect(resultPromise).resolves.toBe('unknown');
    });

    it('keeps a credential already known REVOKED as revoked when its list is oversized', async () => {
      const resultPromise = service.isRevoked(buildCredential({ lifeCycleStatus: 'REVOKED' }));
      httpTestingController.expectOne(STATUS_LIST_URL).flush(jwtWithEncodedList(bomb));
      await expect(resultPromise).resolves.toBe('revoked');
    });

    it('reads a list exactly at the cap', async () => {
      const resultPromise = service.isRevoked(buildCredential());
      httpTestingController.expectOne(STATUS_LIST_URL)
        .flush(jwtWithEncodedList(pako.deflate(new Uint8Array(STATUS_LIST_MAX_INFLATED_BYTES))));
      await expect(resultPromise).resolves.toBe('not-revoked');
    });

    it('answers "unknown" for a list that is not valid deflate data', async () => {
      const resultPromise = service.isRevoked(buildCredential());
      httpTestingController.expectOne(STATUS_LIST_URL).flush(jwtWithEncodedList(new Uint8Array([1, 2, 3, 4])));
      await expect(resultPromise).resolves.toBe('unknown');
    });
  });
});
