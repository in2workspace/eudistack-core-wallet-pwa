import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { CredentialCacheService } from 'src/app/shared/services/credential-cache.service';
import { VerifiableCredential } from '../models/verifiable-credential';
import { CredentialStatusCheckService } from './credential-status-check.service';
import { CredentialVerificationService } from './credential-verification.service';
import { WalletService } from './wallet.service';

function credential(overrides: Partial<VerifiableCredential> = {}): VerifiableCredential {
  return { id: 'vc-1', lifeCycleStatus: 'VALID', ...overrides } as VerifiableCredential;
}

const withStatusList = {
  statusListCredential: 'https://issuer.example.com/status-list/1',
  statusListIndex: '3',
} as VerifiableCredential['credentialStatus'];

describe('CredentialStatusCheckService', () => {
  let service: CredentialStatusCheckService;
  let cache: CredentialCacheService;
  let isRevoked: jest.Mock;
  let updateCredentialStatus: jest.Mock;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    isRevoked = jest.fn().mockResolvedValue('not-revoked');
    updateCredentialStatus = jest.fn().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [
        { provide: CredentialVerificationService, useValue: { isRevoked } },
        { provide: WalletService, useValue: { updateCredentialStatus } },
      ],
    });
    service = TestBed.inject(CredentialStatusCheckService);
    cache = TestBed.inject(CredentialCacheService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const statusOf = (id: string) => cache.credentials().find(c => c.id === id)?.lifeCycleStatus;

  describe('expiry', () => {
    it('expires a valid credential whose expiry date has passed and saves it in the service', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'old', validUntil: '2020-01-01T00:00:00.000Z' })]);

      // Act
      await service.checkAll();

      // Assert
      expect(statusOf('old')).toBe('EXPIRED');
      expect(updateCredentialStatus).toHaveBeenCalledWith('old', 'EXPIRED');
    });

    it('leaves a future, unparseable or absent expiry date untouched', async () => {
      // Arrange
      cache.setLoaded([
        credential({ id: 'new', validUntil: '2099-01-01T00:00:00.000Z' }),
        credential({ id: 'bad', validUntil: 'not-a-date' }),
        credential({ id: 'none' }),
      ]);

      // Act
      await service.checkAll();

      // Assert
      expect(cache.credentials().every(c => c.lifeCycleStatus === 'VALID')).toBe(true);
      expect(updateCredentialStatus).not.toHaveBeenCalled();
    });

    it('does not touch a credential that is already revoked', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'r', lifeCycleStatus: 'REVOKED', validUntil: '2020-01-01T00:00:00.000Z' })]);

      // Act
      await service.checkAll();

      // Assert
      expect(statusOf('r')).toBe('REVOKED');
      expect(updateCredentialStatus).not.toHaveBeenCalled();
    });
  });

  describe('revocation', () => {
    beforeEach(() => {
      cache.setLoaded([credential({ credentialStatus: withStatusList })]);
    });

    it('revokes the credential and saves it when its status list marks it', async () => {
      // Arrange
      isRevoked.mockResolvedValue('revoked');

      // Act
      await service.checkAll();

      // Assert
      expect(statusOf('vc-1')).toBe('REVOKED');
      expect(updateCredentialStatus).toHaveBeenCalledWith('vc-1', 'REVOKED');
      expect(cache.uncheckedStatusIds().has('vc-1')).toBe(false);
    });

    it('keeps the last known status and flags it as not checked when the status list does not answer', async () => {
      // Arrange
      isRevoked.mockResolvedValue('unknown');

      // Act
      await service.checkAll();

      // Assert — a failed check is never read as "not revoked"
      expect(statusOf('vc-1')).toBe('VALID');
      expect(updateCredentialStatus).not.toHaveBeenCalled();
      expect(cache.uncheckedStatusIds().has('vc-1')).toBe(true);
    });

    it('clears the not-checked flag once the status list answers', async () => {
      // Arrange
      cache.markStatusUnchecked('vc-1');
      isRevoked.mockResolvedValue('not-revoked');

      // Act
      await service.checkAll();

      // Assert
      expect(statusOf('vc-1')).toBe('VALID');
      expect(cache.uncheckedStatusIds().has('vc-1')).toBe(false);
    });

    it('gives a revoked credential back its status when its list no longer marks it', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'r', lifeCycleStatus: 'REVOKED', credentialStatus: withStatusList, validUntil: '2099-01-01T00:00:00.000Z' })]);
      service.rememberRevocation('r');
      isRevoked.mockResolvedValue('not-revoked');

      // Act
      await service.checkAll();
      service.reapplyKnownRevocations();

      // Assert
      expect(statusOf('r')).toBe('VALID');
      expect(updateCredentialStatus).toHaveBeenCalledWith('r', 'VALID');
    });

    it('restores an expired one as expired, not valid', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'r', lifeCycleStatus: 'REVOKED', credentialStatus: withStatusList, validUntil: '2020-01-01T00:00:00.000Z' })]);
      isRevoked.mockResolvedValue('not-revoked');

      // Act
      await service.checkAll();

      // Assert
      expect(statusOf('r')).toBe('EXPIRED');
    });

    it('leaves a revoked credential alone when its list still marks it or cannot be read', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'r', lifeCycleStatus: 'REVOKED', credentialStatus: withStatusList })]);

      // Act
      isRevoked.mockResolvedValue('revoked');
      await service.checkAll();
      isRevoked.mockResolvedValue('unknown');
      await service.checkAll();

      // Assert
      expect(statusOf('r')).toBe('REVOKED');
      expect(updateCredentialStatus).not.toHaveBeenCalled();
    });

    it('does not check a credential without a status list', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'plain' })]);

      // Act
      await service.checkAll();

      // Assert
      expect(isRevoked).not.toHaveBeenCalled();
    });

    it('keeps checking the others when one check throws', async () => {
      // Arrange
      cache.setLoaded([
        credential({ id: 'a', credentialStatus: withStatusList }),
        credential({ id: 'b', credentialStatus: withStatusList }),
      ]);
      isRevoked.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('revoked');

      // Act
      await service.checkAll();

      // Assert
      expect(statusOf('a')).toBe('VALID');
      expect(statusOf('b')).toBe('REVOKED');
    });
  });

  describe('saving the status', () => {
    it('shows the new status even when the service cannot save it, and does not reject', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'old', validUntil: '2020-01-01T00:00:00.000Z' })]);
      updateCredentialStatus.mockReturnValue(throwError(() => new Error('service down')));

      // Act
      await expect(service.checkAll()).resolves.toBeUndefined();

      // Assert
      expect(statusOf('old')).toBe('EXPIRED');
    });
  });

  describe('concurrent checks', () => {
    it('a call during a check joins it and adds one more pass; several calls add only one', async () => {
      // Arrange
      cache.setLoaded([credential({ credentialStatus: withStatusList })]);

      // Act
      const first = service.checkAll();
      const second = service.checkAll();
      const third = service.checkAll();
      await Promise.all([first, second, third]);

      // Assert
      expect(second).toBe(first);
      expect(isRevoked).toHaveBeenCalledTimes(2);
    });

    it('a check requested after the previous one ended starts a new one', async () => {
      // Arrange
      cache.setLoaded([credential({ credentialStatus: withStatusList })]);

      // Act
      await service.checkAll();
      await service.checkAll();

      // Assert
      expect(isRevoked).toHaveBeenCalledTimes(2);
    });

    it('the extra pass checks the copy that arrived while the first one ran', async () => {
      // Arrange
      cache.setLoaded([credential({ id: 'a', credentialStatus: withStatusList })]);
      let finishFirst!: (value: string) => void;
      isRevoked.mockReturnValueOnce(new Promise<string>(resolve => { finishFirst = resolve; }));
      const run = service.checkAll();

      // Act — a new synchronization replaces the copy, and asks for a check, while the first one waits
      cache.setLoaded([
        credential({ id: 'a', credentialStatus: withStatusList }),
        credential({ id: 'b', credentialStatus: withStatusList }),
      ]);
      void service.checkAll();
      isRevoked.mockResolvedValue('revoked');
      finishFirst('not-revoked');
      await run;

      // Assert
      expect(statusOf('b')).toBe('REVOKED');
    });
  });

  describe('reset', () => {
    it('forgets the revocations remembered by the previous session', () => {
      // Arrange
      cache.setLoaded([credential({ id: 'vc-1' })]);
      service.rememberRevocation('vc-1');

      // Act
      service.reset();
      service.reapplyKnownRevocations();

      // Assert
      expect(statusOf('vc-1')).toBe('VALID');
    });

    it('discards the result of a check that was in progress', async () => {
      // Arrange
      cache.setLoaded([credential({ credentialStatus: withStatusList })]);
      let finish!: (value: string) => void;
      isRevoked.mockReturnValue(new Promise<string>(resolve => { finish = resolve; }));
      const run = service.checkAll();

      // Act — the session ends, then the late answer arrives
      service.reset();
      finish('revoked');
      await run;

      // Assert
      expect(statusOf('vc-1')).toBe('VALID');
      expect(updateCredentialStatus).not.toHaveBeenCalled();
    });

    it('lets a new check start even if the previous one never finishes', async () => {
      // Arrange
      cache.setLoaded([credential({ credentialStatus: withStatusList })]);
      isRevoked.mockReturnValueOnce(new Promise<string>(() => undefined));
      void service.checkAll();

      // Act
      service.reset();
      isRevoked.mockResolvedValue('revoked');
      await service.checkAll();

      // Assert
      expect(isRevoked).toHaveBeenCalledTimes(2);
      expect(statusOf('vc-1')).toBe('REVOKED');
    });
  });

  describe('known revocations', () => {
    it('re-applies a remembered revocation after the copy is reloaded', () => {
      // Arrange
      cache.setLoaded([credential({ id: 'vc-1' })]);
      service.rememberRevocation('vc-1');

      // Act
      service.reapplyKnownRevocations();

      // Assert
      expect(statusOf('vc-1')).toBe('REVOKED');
    });
  });
});
