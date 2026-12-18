/// <reference types="node" />
import { readFileSync } from 'fs';
import { join } from 'path';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { VcViewComponent } from './vc-view.component';
import { WalletService } from 'src/app/core/services/wallet.service';
import { VerifiableCredential } from 'src/app/core/models/verifiable-credential';
import { Observable, of, throwError } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { RouterTestingModule } from '@angular/router/testing';
import { CallbackPage } from 'src/app/features/callback/callback.page';
import { ComponentRef } from '@angular/core';
import { SupportChannelService } from 'src/app/core/services/support-channel.service';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import { CredentialVerificationService } from 'src/app/core/services/credential-verification.service';
import { CredentialCacheService } from 'src/app/shared/services/credential-cache.service';
import { IssuerSignatureService } from 'src/app/core/services/issuer-signature.service';
import { convertToParamMap, Router } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

class WalletServiceMock {
  getVCinCBOR(credential: VerifiableCredential) {
    return of('mock_cbor_string');
  }
  requestSignature(credentialId: string): Observable<any> {
    return of({ success: true });
  }
  updateCredentialStatus = jest.fn().mockReturnValue(of(undefined));
}

class CredentialDisplayServiceMock {
  getCardFields = jest.fn().mockResolvedValue([]);
  getDisplayName = jest.fn().mockResolvedValue('Test Credential');
  getFormatLabel = jest.fn().mockReturnValue('');
  getDetailSections = jest.fn().mockResolvedValue([]);
}

class CredentialVerificationServiceMock {
  getCheckKeys = jest.fn().mockReturnValue([]);
  runCheck = jest.fn().mockResolvedValue({ key: 'test', status: 'passed' });
}

// The card asks for the issuer signature; trusted unless a test says otherwise.
const issuerSignatureMock = { verifyCredential: jest.fn() };

class ActivatedRouteMock {
  private readonly _queryParamMap$ = new BehaviorSubject(convertToParamMap({}));
  public readonly queryParamMap = this._queryParamMap$.asObservable();

  public setQueryParams(params: Record<string, any>): void {
    this._queryParamMap$.next(convertToParamMap(params));
  }
}

describe('VcViewComponent', () => {
  let component: VcViewComponent;
  let componentRef: ComponentRef<VcViewComponent>;
  let fixture: ComponentFixture<VcViewComponent>;
  let walletService: WalletService;
  let router: Router;

  beforeEach(async () => {
    issuerSignatureMock.verifyCredential.mockReset().mockResolvedValue({ status: 'trusted' });
    await TestBed.configureTestingModule({
      imports: [
        RouterTestingModule.withRoutes([{path:'tabs/credentials', component:CallbackPage}]),
        TranslateModule.forRoot(),
        VcViewComponent,
      ],
      providers: [
        {
          provide: SupportChannelService,
          useValue: { channels: () => ({ email: '', helpCenterUrl: null, issueTrackerUrl: '', supportUrl: '' }) },
        },
        { provide: WalletService, useClass: WalletServiceMock },
        { provide: CredentialDisplayService, useClass: CredentialDisplayServiceMock },
        { provide: CredentialVerificationService, useClass: CredentialVerificationServiceMock },
        { provide: IssuerSignatureService, useValue: issuerSignatureMock },
        { provide: ActivatedRoute, useClass: ActivatedRouteMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VcViewComponent);
    component = fixture.componentInstance;
    componentRef = fixture.componentRef;
    walletService = TestBed.inject(WalletService);
    router = TestBed.inject(Router);

    componentRef.setInput('credentialInput$', {
      '@context': [],
      id: 'testId',
      type: ['learcredential.employee.w3c.4'],
      issuer: { id: 'issuerId' },
      validFrom: '',
      validUntil: new Date(Date.now() + 86400000).toISOString(),
      credentialSubject: {
        mandate: {
          id: 'mandateId',
          mandator: {
            commonName: '',
            serialNumber: '',
            organization: '',
            country: '',
            organizationIdentifier: ''
          },
          mandatee: {
            id: 'mandateeId',
            firstName: '',
            lastName: '',
            email: '',
            employeeId: '',
            domain: '',
            ipAddress: ''
          },
          power: [
            {
              id: '',
              type: '',
              domain: '',
              function: '',
              action: [''],
            },
          ]
        },
      },
      lifeCycleStatus: "ISSUED",
      credentialStatus: {} as any,
    });

    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('qrView should handle credential correctly if not expired', () => {
    const mockCBOR = 'mock_cbor_string';
    jest.spyOn(walletService, 'getVCinCBOR').mockReturnValue(of(mockCBOR));

    component.qrView();

    expect(walletService.getVCinCBOR).toHaveBeenCalledWith(component.credentialInput$());
    expect(component.cred_cbor).toEqual(mockCBOR);
    expect(component.isAlertOpenNotFound).toBeFalsy();
  });

  it('setOpen should correctly set isModalOpen', () => {
    component.setOpen(true);
    expect(component.isModalOpen).toBeTruthy();

    component.setOpen(false);
    expect(component.isModalOpen).toBeFalsy();
  });

  it('setOpenNotFound should correctly set isAlertOpenNotFound', () => {
    component.setOpenNotFound(true);
    expect(component.isAlertOpenNotFound).toBeTruthy();

    component.setOpenNotFound(false);
    expect(component.isAlertOpenNotFound).toBeFalsy();
  });

  it('setOpenDeleteNotFound should correctly set isAlertOpenDeleteNotFound', () => {
    component.setOpenDeleteNotFound(true);
    expect(component.isAlertOpenDeleteNotFound).toBeTruthy();

    component.setOpenDeleteNotFound(false);
    expect(component.isAlertOpenDeleteNotFound).toBeFalsy();
  });

  it('setOpenExpirationNotFound should correctly set isAlertExpirationOpenNotFound', () => {
    component.setOpenExpirationNotFound(true);
    expect(component.isAlertExpirationOpenNotFound).toBeTruthy();

    component.setOpenExpirationNotFound(false);
    expect(component.isAlertExpirationOpenNotFound).toBeFalsy();
  });

  it('deleteVC should set isModalDeleteOpen to true', () => {
    component.deleteVC();
    expect(component.isModalDeleteOpen).toBeTruthy();
  });

  it('unsignedInfo should set isModalUnsignedOpen to true', () => {
    const mockEvent = new Event('click');
    component.unsignedInfo(mockEvent);
    expect(component.isModalUnsignedOpen).toBeTruthy();
  });

  it('clicking on delete button in deleteButtons should change isModalDeleteOpen accordingly', () => {
    jest.spyOn(component.vcEmit, 'emit');

    component.deleteButtons[0].handler();
    expect(component.isModalDeleteOpen).toBeFalsy();

    component.isModalDeleteOpen = false;

    component.deleteButtons[1].handler();
    expect(component.isModalDeleteOpen).toBeTruthy();
    expect(component.vcEmit.emit).toHaveBeenCalledWith(
      component.credentialInput$()
    );
  });

  it('clicking on OK button in alertButtons should set isModalOpen correctly', () => {
    component.alertButtons[0].handler();
    expect(component.isModalOpen).toBeTruthy();
  });

  it('clicking on close button in unsignedButtons should change isModalUnsignedOpen accordingly', () => {
    jest.spyOn(component.vcEmit, 'emit');

    component.unsignedButtons[0].handler();
    expect(component.isModalUnsignedOpen).toBeFalsy();
  });

  it('qrView should handle HTTP errors correctly', () => {
    const mockError = new Error('Network issue');
    jest.spyOn(walletService, 'getVCinCBOR').mockReturnValue(throwError(() => mockError));

    component.qrView();

    expect(component.isAlertOpenNotFound).toBeTruthy();
  });

  it('should call deleteVC when keydown event with key "Enter" and action "delete"', fakeAsync(() => {
    jest.spyOn(component, 'deleteVC');
    const event = new KeyboardEvent('keydown', { key: 'Enter' });
    component.handleButtonKeydown(event, 'delete');
    tick();
    expect(component.deleteVC).toHaveBeenCalled();
  }));

  it('should call setOpen when keydown event with key " " and action "close"', fakeAsync(() => {
    jest.spyOn(component, 'setOpen');
    const event = new KeyboardEvent('keydown', { key: ' ' });
    component.handleButtonKeydown(event, 'close');
    tick();
    expect(component.setOpen).toHaveBeenCalledWith(false);
  }));

  it('should call unsignedInfo when keydown event with key "Enter" and action "info"', fakeAsync(() => {
    jest.spyOn(component, 'unsignedInfo');
    const event = new KeyboardEvent('keydown', { key: 'Enter' });
    component.handleButtonKeydown(event, 'info');
    tick();
    expect(component.unsignedInfo).toHaveBeenCalled();
  }));

  it('should prevent default behavior for button keydown event', fakeAsync(() => {
    const event = new KeyboardEvent('keydown', { key: 'Enter' });
    jest.spyOn(event, 'preventDefault');
    component.handleButtonKeydown(event, 'delete');
    tick();
    expect(event.preventDefault).toHaveBeenCalled();
  }));

  it('openDetailModal should navigate to credentials with id query param', async () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    await component.openDetailModal();
    expect(navigateSpy).toHaveBeenCalledWith(['/tabs/credentials'], {
      queryParams: { id: 'testId' },
      queryParamsHandling: 'merge',
    });
  });

   it('openDetailModal should not navigate when detail view is disabled', async () => {
      const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

      componentRef.setInput('enableDetailView$', false);
      fixture.detectChanges();
      await fixture.whenStable();

      await component.openDetailModal();

      expect(navigateSpy).not.toHaveBeenCalled();
    });
  

  it('closeDetailModal should navigate clearing id query param when detail view is active and enabled', () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    componentRef.setInput('enableDetailView$', true);
    componentRef.setInput('selectedVcId', component.credentialInput$().id);
    fixture.detectChanges();

    component.closeDetailModal();

    expect(navigateSpy).toHaveBeenCalledWith(['/tabs/credentials'], {
      queryParams: { id: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  describe('expiryStatus', () => {
    it('should return "valid" when validUntil is far in the future', () => {
      const future = new Date(Date.now() + 365 * 86400000).toISOString();
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        validUntil: future,
      });
      fixture.detectChanges();
      expect(component.expiryStatus()).toBe('valid');
    });

    it('should return "expiring-soon" when validUntil is within 30 days', () => {
      const soon = new Date(Date.now() + 15 * 86400000).toISOString();
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        validUntil: soon,
      });
      fixture.detectChanges();
      expect(component.expiryStatus()).toBe('expiring-soon');
    });

    it('should return "expired" when validUntil is in the past', () => {
      const past = new Date(Date.now() - 86400000).toISOString();
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        validUntil: past,
      });
      fixture.detectChanges();
      expect(component.expiryStatus()).toBe('expired');
    });

    it('should return "valid" when validUntil is empty', () => {
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        validUntil: '',
      });
      fixture.detectChanges();
      expect(component.expiryStatus()).toBe('valid');
    });
  });

  describe('copyToClipboard', () => {
    let originalClipboard: typeof navigator.clipboard;
    let showToastSpy: jest.SpyInstance;

    beforeEach(() => {
      originalClipboard = navigator.clipboard;
      (navigator as any).clipboard = {
        writeText: jest.fn().mockResolvedValue(undefined),
      };
      showToastSpy = jest.spyOn((component as any).toastService, 'showInfoToastByTranslateLabel').mockImplementation(() => {});
    });

    afterEach(() => {
      (navigator as any).clipboard = originalClipboard;
      showToastSpy.mockRestore();
      jest.clearAllMocks();
    });

    it('should copy text to clipboard and show toast on success', async () => {
      const text = 'test text';
      await component.copyToClipboard(text);
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(text);
      expect(showToastSpy).toHaveBeenCalledWith('vc-fields.copy-success', 2000);
    });
  });

  it('should add credentialEncoded section for machine credential type when building detail sections', async () => {
    const current = component.credentialInput$();
    const machineVc = {
      ...current,
      type: ['learcredential.machine.w3c.3'],
      credentialEncoded: 'encoded_value' as any,
    } as any;
    componentRef.setInput('credentialInput$', machineVc);
    fixture.detectChanges();
    expect(component.credentialType()).toBe('learcredential.machine.w3c.3');
    await (component as any).updateDetailSections(machineVc);

    const encodedSection = component.detailViewSections$().find(
      s => s.section === 'vc-fields.credentialEncoded'
    );
    expect(encodedSection).toBeTruthy();
    expect(encodedSection?.fields.length).toBe(1);
    expect(encodedSection?.fields[0].label).toBe('vc-fields.credentialEncoded');
    expect(encodedSection?.fields[0].value).toBe('encoded_value');
  });

  it('should add credentialEncoded section for LEARCredentialMachine type array', async () => {
    const current = component.credentialInput$();
    const machineVc = {
      ...current,
      type: ['VerifiableCredential', 'LEARCredentialMachine'],
      credentialEncoded: 'encoded_machine_value' as any,
    } as any;
    componentRef.setInput('credentialInput$', machineVc);
    fixture.detectChanges();
    expect(component.credentialType()).toBe('LEARCredentialMachine');

    await (component as any).updateDetailSections(machineVc);

    const encodedSection = component.detailViewSections$().find(
      s => s.section === 'vc-fields.credentialEncoded'
    );
    expect(encodedSection).toBeTruthy();
    expect(encodedSection?.fields[0].label).toBe('vc-fields.credentialEncoded');
    expect(encodedSection?.fields[0].value).toBe('encoded_machine_value');
  });

  it('should add credentialEncoded section for gx:LabelCredential type array', async () => {
    const current = component.credentialInput$();
    const labelVc = {
      ...current,
      type: ['VerifiableCredential', 'gx:LabelCredential'],
      credentialEncoded: 'encoded_label_value' as any,
    } as any;
    componentRef.setInput('credentialInput$', labelVc);
    fixture.detectChanges();
    expect(component.credentialType()).toBe('gx:LabelCredential');

    await (component as any).updateDetailSections(labelVc);

    const encodedSection = component.detailViewSections$().find(
      s => s.section === 'vc-fields.credentialEncoded'
    );
    expect(encodedSection).toBeTruthy();
    expect(encodedSection?.fields[0].label).toBe('vc-fields.credentialEncoded');
    expect(encodedSection?.fields[0].value).toBe('encoded_label_value');
  });

  it('should NOT add credentialEncoded section for machine/label type when credentialEncoded is missing', async () => {
    const current = component.credentialInput$();
    const labelVcWithoutEncoded = {
      ...current,
      type: ['VerifiableCredential', 'gx:LabelCredential'],
    } as any;
    delete labelVcWithoutEncoded.credentialEncoded;
    componentRef.setInput('credentialInput$', labelVcWithoutEncoded);
    fixture.detectChanges();

    await (component as any).updateDetailSections(labelVcWithoutEncoded);

    const encodedSection = component.detailViewSections$().find(
      s => s.section === 'vc-fields.credentialEncoded'
    );
    expect(encodedSection).toBeUndefined();
  });

  it('should NOT add credentialEncoded section for non-machine/label type even with credentialEncoded', async () => {
    const current = component.credentialInput$();
    const employeeVc = {
      ...current,
      type: ['VerifiableCredential', 'LEARCredentialEmployee'],
      credentialEncoded: 'encoded_value' as any,
    } as any;
    componentRef.setInput('credentialInput$', employeeVc);
    fixture.detectChanges();

    await (component as any).updateDetailSections(employeeVc);

    const encodedSection = component.detailViewSections$().find(
      s => s.section === 'vc-fields.credentialEncoded'
    );
    expect(encodedSection).toBeUndefined();
  });

  it('should use issuer string when issuer is a plain string when building detail sections', async () => {
    const current = component.credentialInput$();
    componentRef.setInput('credentialInput$', {
      ...current,
      issuer: 'did:example:issuer'
    });
    fixture.detectChanges();
    await (component as any).updateDetailSections(component.credentialInput$());

    const credentialInfoSection = component.detailViewSections$().find(
      s => s.section === 'vc-fields.title'
    );
    expect(credentialInfoSection).toBeTruthy();

    const issuerIdField = credentialInfoSection!.fields.find(
      f => f.label === 'vc-fields.credentialInfo.issuerId'
    );
    expect(issuerIdField).toBeTruthy();
    expect(issuerIdField!.value).toBe('did:example:issuer');
  });

  describe('statusChanged', () => {
    it('should emit statusChanged and call updateCredentialStatus when status changes', () => {
      jest.spyOn(component.statusChanged, 'emit');

      // Set credential to VALID so the status change triggers
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        lifeCycleStatus: 'VALID',
      });
      fixture.detectChanges();

      // Call the private method via bracket notation
      (component as any).updateLifeCycleStatus('REVOKED');

      expect(walletService.updateCredentialStatus).toHaveBeenCalledWith('testId', 'REVOKED');
      expect(component.statusChanged.emit).toHaveBeenCalledWith({ id: 'testId', status: 'REVOKED' });
    });

    it('should NOT emit statusChanged when status is the same', () => {
      jest.spyOn(component.statusChanged, 'emit');

      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        lifeCycleStatus: 'REVOKED',
      });
      fixture.detectChanges();

      (component as any).updateLifeCycleStatus('REVOKED');

      expect(walletService.updateCredentialStatus).not.toHaveBeenCalled();
      expect(component.statusChanged.emit).not.toHaveBeenCalled();
    });

    it('should not mutate the credential input directly', () => {
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        lifeCycleStatus: 'VALID',
      });
      fixture.detectChanges();

      const credBefore = component.credentialInput$();
      (component as any).updateLifeCycleStatus('EXPIRED');

      // The component should NOT have mutated the input — parent owns that
      expect(credBefore.lifeCycleStatus).toBe('VALID');
    });
  });

  describe('verifyCredential', () => {
    let verificationService: CredentialVerificationServiceMock;

    beforeEach(() => {
      verificationService = TestBed.inject(CredentialVerificationService) as unknown as CredentialVerificationServiceMock;
      // Skip the artificial UI pacing delays so the checks resolve immediately.
      jest.spyOn(component as any, 'delay').mockResolvedValue(undefined);
    });

    it('should end as "unknown", notify via toast (not the in-modal banner), and NOT persist REVOKED when the status check could not be completed', async () => {
      // Arrange
      verificationService.getCheckKeys.mockReturnValue(['status']);
      verificationService.runCheck.mockResolvedValue({
        key: 'status',
        status: 'error',
        detail: 'verification.detail-check-error',
      });
      const updateStatusSpy = jest.spyOn(walletService, 'updateCredentialStatus');
      const toastSpy = jest.spyOn((component as any).toastService, 'showInfoToastByTranslateLabel').mockImplementation(() => {});

      // Act
      await component.verifyCredential();

      // Assert — fail-closed on uncertainty: never shown as valid, never persisted as revoked;
      // the explanation is delivered as a top notification, consistent with the rest of the
      // app's messages, not the in-modal result banner (reserved for confirmed outcomes).
      expect(component.verifyOverall).toBe('unknown');
      expect(toastSpy).toHaveBeenCalledWith('verification.result-unknown', 5000, 'warning');
      expect(updateStatusSpy).not.toHaveBeenCalled();
    });

    it('flags the status as not checked when the status list does not answer, and clears the flag once it does', async () => {
      // Arrange
      const cache = TestBed.inject(CredentialCacheService);
      verificationService.getCheckKeys.mockReturnValue(['status']);
      verificationService.runCheck.mockResolvedValue({ key: 'status', status: 'error', detail: 'verification.detail-check-error' });
      jest.spyOn((component as any).toastService, 'showInfoToastByTranslateLabel').mockImplementation(() => {});

      // Act
      await component.verifyCredential();

      // Assert
      expect(cache.uncheckedStatusIds().has('testId')).toBe(true);
      expect(component.statusUnchecked()).toBe(true);

      // Arrange — the list answers the next time
      verificationService.runCheck.mockResolvedValue({ key: 'status', status: 'passed' });
      (component as any).verifyLocked = false;

      // Act
      await component.verifyCredential();

      // Assert
      expect(cache.uncheckedStatusIds().has('testId')).toBe(false);
      expect(component.statusUnchecked()).toBe(false);
    });

    it('names the check that could not be completed in the notification', async () => {
      const toastSpy = jest.spyOn((component as any).toastService, 'showInfoToastByTranslateLabel').mockImplementation(() => {});
      const cache = TestBed.inject(CredentialCacheService);
      verificationService.getCheckKeys.mockReturnValue(['issuer', 'status']);

      verificationService.runCheck.mockImplementation(async (key: string) => key === 'issuer'
        ? { key, status: 'error', detail: 'verification.detail-issuer-untrusted' }
        : { key, status: 'passed' });
      await component.verifyCredential();
      expect(toastSpy).toHaveBeenLastCalledWith('verification.result-issuer-unverified', 5000, 'warning');
      expect(cache.uncheckedStatusIds().has('testId')).toBe(false);

      (component as any).verifyLocked = false;
      verificationService.runCheck.mockImplementation(async (key: string) => key === 'issuer'
        ? { key, status: 'passed' }
        : { key, status: 'error', detail: 'verification.detail-no-status-list' });
      await component.verifyCredential();
      expect(toastSpy).toHaveBeenLastCalledWith('verification.result-no-status-list', 5000, 'warning');
      // No status list is not "the list did not answer": no last-known-status notice.
      expect(cache.uncheckedStatusIds().has('testId')).toBe(false);
    });

    it('should end as "invalid" and persist REVOKED when the status check confirms revocation', async () => {
      // Arrange
      verificationService.getCheckKeys.mockReturnValue(['status']);
      verificationService.runCheck.mockResolvedValue({
        key: 'status',
        status: 'failed',
        detail: 'verification.detail-revoked',
      });

      // Act
      await component.verifyCredential();

      // Assert
      expect(component.verifyOverall).toBe('invalid');
      expect(component.verifyResultKey).toBe('verification.result-revoked');
      expect(walletService.updateCredentialStatus).toHaveBeenCalledWith('testId', 'REVOKED');
    });

    it('should end as "invalid" with the generic message when a check fails for a reason other than revocation or expiration', async () => {
      // Arrange
      verificationService.getCheckKeys.mockReturnValue(['issuer']);
      verificationService.runCheck.mockResolvedValue({ key: 'issuer', status: 'failed' });

      // Act
      await component.verifyCredential();

      // Assert
      expect(component.verifyOverall).toBe('invalid');
      expect(component.verifyResultKey).toBe('verification.result-invalid');
      expect(walletService.updateCredentialStatus).not.toHaveBeenCalled();
    });

    it('should end as "valid" when every check passes', async () => {
      // Arrange
      verificationService.getCheckKeys.mockReturnValue(['issuer', 'status']);
      verificationService.runCheck.mockImplementation(async (key: string) => ({ key, status: 'passed' as const }));

      // Act
      await component.verifyCredential();

      // Assert
      expect(component.verifyOverall).toBe('valid');
    });

    it('should prioritize a confirmed failure over an unrelated check error', async () => {
      // Arrange — expiration genuinely failed while the status list happened to be unreachable
      verificationService.getCheckKeys.mockReturnValue(['expiration', 'status']);
      verificationService.runCheck.mockImplementation(async (key: string) => {
        if (key === 'expiration') return { key, status: 'failed' as const };
        return { key, status: 'error' as const, detail: 'verification.detail-check-error' };
      });

      // Act
      await component.verifyCredential();

      // Assert — a known, confirmed problem must never be masked by an unrelated network error
      expect(component.verifyOverall).toBe('invalid');
      expect(component.verifyResultKey).toBe('verification.result-expired');
    });
  });

  // AC-10 / NFR-S-142-08: credential content must never be handed to a page
  // translation engine, regardless of whether the EUD-142 runtime translation
  // feature is enabled or even available on the device (AD-4). Double marking
  // (container + value element) because ion-modal reparents its content into
  // the ion-app tree, where inheritance from the original host is not reliable.
  describe('translate="no" shielding (AC-10, NFR-S-142-08)', () => {
    it('marks the credential card container as non-translatable', () => {
      const card = fixture.nativeElement.querySelector('ion-card.credential-card');
      expect(card.getAttribute('translate')).toBe('no');
    });

    it('marks the card title as non-translatable', () => {
      const title = fixture.nativeElement.querySelector('.card-title');
      expect(title.getAttribute('translate')).toBe('no');
    });

    it('marks each card field value as non-translatable', async () => {
      const displayService = TestBed.inject(CredentialDisplayService);
      jest.spyOn(displayService, 'getCardFields').mockResolvedValue([{ label: 'field.label', value: 'Jane Doe' }]);
      componentRef.setInput('credentialInput$', { ...component.credentialInput$() });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const field = fixture.nativeElement.querySelector('.card-preview__value');
      expect(field.getAttribute('translate')).toBe('no');
    });

    // The detail modal's markup (.modal-content, .field-value, .structured-value/-label,
    // .copy-row__text) lives inside <ion-modal><ng-template>. @ionic/angular's IonModal
    // wrapper only materializes that ng-template into the DOM (via NgTemplateOutlet) once
    // `isCmpOpen` flips true, which happens on real Ionic overlay lifecycle events dispatched
    // by the @ionic/core Stencil custom element — not registered in this repo's Jest/jsdom
    // setup (no other spec in the repo renders ion-modal content either). Their translate="no"
    // markings (verified present in vc-view.component.html) are therefore checked manually per
    // the AC-10/NFR-S-142-08 checklist in quality-report.md, consistent with the test matrix's
    // own "Manual" row in technical-design.md §2.3.

    // The verification modal (opened by a *sibling* <ion-modal>, not the
    // detail modal above) has the exact same rendering limitation under
    // jsdom. Rather than rely on the same manual-only checklist a second
    // time — which is precisely how F1 (security-auditor full-mode review,
    // EUD-142) shipped without a translate="no" marker on this modal's
    // content and its issuer/date detail span — this parses the raw
    // template source and asserts the attribute is present on every element
    // that renders credential-provenance data, across both modals. A
    // structural regression (removing the attribute, or adding a new
    // unshielded credential-data binding) now fails CI instead of requiring
    // a human to remember the checklist.
    describe('template-source structural check (F1/F8 regression guard)', () => {
      const templateSource = readFileSync(join(__dirname, 'vc-view.component.html'), 'utf-8');

      function openingTagContaining(needle: string): string {
        const idx = templateSource.indexOf(needle);
        expect(idx).toBeGreaterThan(-1); // the expression must actually exist in the template
        const tagStart = templateSource.lastIndexOf('<', idx);
        const tagEnd = templateSource.indexOf('>', tagStart);
        return templateSource.slice(tagStart, tagEnd + 1);
      }

      it.each([
        ['card title', '{{ displayName() || credentialType }}'],
        ['card preview value', '{{ field.value }}'],
        ['drawer issuer name', '{{ issuedBy }}'],
        ['drawer content container', 'class="drawer-content"'],
        ['verification row value (issuer/dates)', '{{ row.value }}'],
        ['power name', '{{ item.label }}'],
        ['power action', '{{ action }}'],
        ['claim field value', '[title]="field.value"'],
      ])('%s carries [attr.translate]="\'no\'"', (_name, needle) => {
        expect(openingTagContaining(needle)).toContain('[attr.translate]="\'no\'"');
      });
    });
  });


  describe('powerActions', () => {
    it('returns the translated action entries as provided', () => {
      const actions = component.powerActions({ label: 'Alta (DOME)', value: 'Ejecutar, Crear', values: ['Ejecutar', 'Crear'] });

      expect(actions).toEqual(['Ejecutar', 'Crear']);
    });

    it('keeps an entry containing a comma as a single action', () => {
      const actions = component.powerActions({ label: 'Alta (DOME)', value: 'Leer, escribir, Crear', values: ['Leer, escribir', 'Crear'] });

      expect(actions).toEqual(['Leer, escribir', 'Crear']);
    });

    it('falls back to splitting value when no entries are provided', () => {
      const actions = component.powerActions({ label: 'Onboarding (DOME)', value: 'Execute, Create' });

      expect(actions).toEqual(['Execute', 'Create']);
    });
  });

  describe('verifyOnKeydown', () => {
    function keydown(key: string): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key, cancelable: true });
      component.verifyOnKeydown(event);
      return event;
    }

    it('runs the verification on Enter and suppresses the synthetic click', () => {
      const spy = jest.spyOn(component, 'verifyCredential').mockResolvedValue(undefined);

      const event = keydown('Enter');

      expect(spy).toHaveBeenCalledTimes(1);
      // ion-button renders a native <button>, which fires click on Enter/Space by
      // itself. Without preventDefault the handler and the click would both run.
      expect(event.defaultPrevented).toBe(true);
    });

    it('runs the verification on Space and suppresses the synthetic click', () => {
      const spy = jest.spyOn(component, 'verifyCredential').mockResolvedValue(undefined);

      const event = keydown(' ');

      expect(spy).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it('ignores any other key', () => {
      const spy = jest.spyOn(component, 'verifyCredential').mockResolvedValue(undefined);

      const event = keydown('Tab');

      expect(spy).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe('expiryStatus and daysUntilExpiry edge cases', () => {
    const withValidUntil = (validUntil: string) => {
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        validUntil,
      });
      fixture.detectChanges();
    };

    it('treats an unparseable validUntil as valid', () => {
      withValidUntil('not-a-date');

      expect(component.expiryStatus()).toBe('valid');
    });

    it('reports no remaining days when validUntil is empty', () => {
      withValidUntil('');

      expect(component.daysUntilExpiry()).toBeNull();
    });

    it('reports the remaining whole days for a future expiry', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-06-01T00:00:00.000Z'));
      withValidUntil('2026-06-11T00:00:00.000Z');

      expect(component.daysUntilExpiry()).toBe(10);

      jest.useRealTimers();
    });

    it('reports no remaining days once the credential has expired', () => {
      withValidUntil(new Date(Date.now() - 86400000).toISOString());

      expect(component.daysUntilExpiry()).toBeNull();
    });
  });

  describe('issuedBy', () => {
    const withIssuer = (issuer: unknown) => {
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        issuer,
      });
      fixture.detectChanges();
    };

    it('prefers the issuer commonName', () => {
      withIssuer({ id: 'issuerId', commonName: 'EUDIStack CA', organization: 'EUDIStack' });

      expect(component.issuedBy).toBe('EUDIStack CA');
    });

    it('falls back to the issuer organization', () => {
      withIssuer({ id: 'issuerId', organization: 'EUDIStack' });

      expect(component.issuedBy).toBe('EUDIStack');
    });

    it('yields an empty string when the issuer has neither', () => {
      withIssuer({ id: 'issuerId' });

      expect(component.issuedBy).toBe('');
    });
  });

  describe('previewFields', () => {
    const withCredential = (overrides: Record<string, unknown>) => {
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        ...overrides,
      });
      fixture.detectChanges();
    };

    const byLabel = (label: string) =>
      component.previewFields().find(f => f.label === label)?.value;

    it('resolves the issuer through organizationIdentifier, then id, then empty', () => {
      withCredential({ issuer: { id: 'did:key:abc', organizationIdentifier: 'VATES-B123' } });
      expect(byLabel('vc-view.preview-issuer')).toBe('VATES-B123');

      withCredential({ issuer: { id: 'did:key:abc' } });
      expect(byLabel('vc-view.preview-issuer')).toBe('did:key:abc');

      withCredential({ issuer: undefined });
      expect(byLabel('vc-view.preview-issuer')).toBe('');
    });

    it('formats a parseable expiry and leaves an unparseable one blank', () => {
      withCredential({ validUntil: '2027-03-15T00:00:00.000Z' });
      expect(byLabel('vc-view.preview-expiry')).toBe('15/03/2027');

      withCredential({ validUntil: 'not-a-date' });
      expect(byLabel('vc-view.preview-expiry')).toBe('');
    });

    it('uses the mandatee full name as the subject name when present', () => {
      const current = component.credentialInput$();
      withCredential({
        credentialSubject: {
          mandate: {
            ...(current.credentialSubject as any).mandate,
            mandatee: {
              ...(current.credentialSubject as any).mandate.mandatee,
              firstName: 'Ada',
              lastName: 'Lovelace',
            },
          },
        },
      });

      expect(byLabel('vc-view.preview-name')).toBe('Ada Lovelace');
    });

    it('masks the name, issuer and expiry while the card is blurred', () => {
      componentRef.setInput('blurred', true);
      fixture.detectChanges();

      const masked = '*'.repeat(15);
      expect(byLabel('vc-view.preview-name')).toBe(masked);
      expect(byLabel('vc-view.preview-issuer')).toBe(masked);
      expect(byLabel('vc-view.preview-expiry')).toBe(masked);
    });
  });

  describe('verificationRows', () => {
    const withCredential = (overrides: Record<string, unknown>) => {
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        ...overrides,
      });
      fixture.detectChanges();
    };

    const rowValue = (key: string) =>
      component.verificationRows.find(r => r.key === key)?.value;

    it('formats the dates and resolves the issuer, blanking what is missing or unparseable', () => {
      withCredential({
        validFrom: '2026-01-02T00:00:00.000Z',
        validUntil: '2027-03-15T00:00:00.000Z',
        issuer: { id: 'did:key:abc', organizationIdentifier: 'VATES-B123' },
      });
      expect(rowValue('issuance')).toBe('02/01/2026');
      expect(rowValue('expiration')).toBe('15/03/2027');
      expect(rowValue('issuer')).toBe('VATES-B123');

      withCredential({ validFrom: '', validUntil: 'not-a-date', issuer: { id: 'did:key:abc' } });
      expect(rowValue('issuance')).toBe('');
      expect(rowValue('expiration')).toBe('');
      expect(rowValue('issuer')).toBe('did:key:abc');

      withCredential({ issuer: {} });
      expect(rowValue('issuer')).toBe('');
    });

    it('prefers an executed check, otherwise mirrors the badge tone', async () => {
      component.verificationChecks = [{ key: 'issuance', status: 'failed' } as any];
      expect(component.verificationRows.find(r => r.key === 'issuance')?.status).toBe('failed');

      component.verificationChecks = [];
      await fixture.whenStable();
      expect(component.verificationRows.every(r => r.status === 'passed')).toBe(true);

      withCredential({ lifeCycleStatus: 'REVOKED' });
      await fixture.whenStable();
      // The issuer row follows the issuer signature: a revoked credential can be genuine.
      const rows = component.verificationRows;
      expect(rows.filter(r => r.key !== 'issuer').every(r => r.status === 'failed')).toBe(true);
      expect(rows.find(r => r.key === 'issuer')?.status).toBe('passed');
    });
  });

  describe('issuer signature', () => {
    const settle = async (status: string) => {
      issuerSignatureMock.verifyCredential.mockResolvedValue({ status });
      componentRef.setInput('credentialInput$', { ...component.credentialInput$(), id: `id-${status}` });
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const issuerRow = () => component.verificationRows.find(r => r.key === 'issuer')?.status;

    it('says "verified" only for a valid signature by a trusted issuer', async () => {
      await settle('trusted');
      expect(component.statusBadge()).toEqual({ label: 'vc-view.badge-verified', tone: 'verified' });
      expect(issuerRow()).toBe('passed');
    });

    it('shows an unverified issuer instead of "verified"', async () => {
      for (const status of ['untrusted', 'unverifiable']) {
        await settle(status);
        expect(component.statusBadge()).toEqual({ label: 'vc-view.badge-unverified', tone: 'unverified' });
        expect(issuerRow()).toBe('unknown');
      }
    });

    it('flags a forged signature', async () => {
      await settle('invalid');
      expect(component.statusBadge()).toEqual({ label: 'vc-view.badge-signature-invalid', tone: 'revoked' });
      expect(issuerRow()).toBe('failed');
    });

    it('shows no badge while the signature is being checked', () => {
      issuerSignatureMock.verifyCredential.mockReturnValue(new Promise(() => undefined));
      componentRef.setInput('credentialInput$', { ...component.credentialInput$(), id: 'pending' });
      fixture.detectChanges();
      expect(component.statusBadge()).toBeNull();
      expect(issuerRow()).toBe('idle');
    });

    it('keeps revoked and expired ahead of the signature result', async () => {
      issuerSignatureMock.verifyCredential.mockResolvedValue({ status: 'untrusted' });
      componentRef.setInput('credentialInput$', { ...component.credentialInput$(), lifeCycleStatus: 'REVOKED' });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(component.statusBadge()?.tone).toBe('revoked');
    });

    it('never shows a check that could not be completed with a green tick', () => {
      component.verificationChecks = [{ key: 'status', status: 'error', detail: 'verification.detail-no-status-list' }];
      expect(component.verificationRows.find(r => r.key === 'status')?.status).toBe('unknown');
    });
  });

  describe('field layout helpers', () => {
    it('classifies wide fields, powers sections and power actions', () => {
      expect(component.isWideField({ label: 'l', value: 'x'.repeat(25) } as any)).toBe(true);
      expect(component.isWideField({ label: 'l', value: 'short' } as any)).toBe(false);
      expect(component.isWideField({ label: 'l' } as any)).toBe(false);

      expect(
        component.isPowersSection({
          section: 's',
          fields: [{ label: 'l', value: 'v', structured: [{}] }],
        } as any)
      ).toBe(true);
      expect(
        component.isPowersSection({ section: 's', fields: [{ label: 'l', value: 'v' }] } as any)
      ).toBe(false);

      expect(component.powerActions({} as any)).toEqual([]);
    });

    it('does not take a list of objects for powers', () => {
      const compliantCredentials = {
        section: 's',
        fields: [{ label: 'l', value: '', structured: [{ label: 'Digest SRI', value: 'x', entries: [{ label: 'ID', value: '1' }] }] }],
      };
      const powers = { section: 's', fields: [{ label: 'l', value: '', structured: [{ label: 'Onboarding (DOME)', value: 'Execute' }] }] };

      expect(component.isObjectListSection(compliantCredentials)).toBe(true);
      expect(component.isPowersSection(compliantCredentials)).toBe(false);
      expect(component.isObjectListSection(powers)).toBe(false);
      expect(component.isPowersSection(powers)).toBe(true);
    });
  });

  describe('iconUrl', () => {
    it('resolves the icon of a known type and nothing for an unknown one', () => {
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        type: ['learcredential.employee.w3c.4'],
      });
      fixture.detectChanges();
      expect(component.iconUrl).toBeDefined();

      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        type: ['SomeUnknownCredentialType'],
      });
      fixture.detectChanges();
      expect(component.iconUrl).toBeUndefined();
    });
  });

  describe('isDetailViewActive$', () => {
    it('is active only when the selected id matches this credential', () => {
      componentRef.setInput('enableDetailView$', true);

      componentRef.setInput('selectedVcId', 'another-id');
      fixture.detectChanges();
      expect(component.isDetailViewActive$()).toBe(false);

      componentRef.setInput('selectedVcId', component.credentialInput$().id);
      fixture.detectChanges();
      expect(component.isDetailViewActive$()).toBe(true);
    });
  });

  describe('navigation and QR guards', () => {
    it('does not navigate to the detail view when the credential has no id', async () => {
      const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
      componentRef.setInput('credentialInput$', { ...component.credentialInput$(), id: '' });
      fixture.detectChanges();

      await component.openDetailModal();

      expect(navigate).not.toHaveBeenCalled();
    });

    it('does not request the CBOR encoding of an expired credential', () => {
      const spy = jest.spyOn(walletService, 'getVCinCBOR');
      componentRef.setInput('credentialInput$', {
        ...component.credentialInput$(),
        lifeCycleStatus: 'EXPIRED',
      });
      fixture.detectChanges();

      component.qrView();

      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('verify modal lifecycle', () => {
    it('opens and closes only from the matching state', () => {
      const back = jest.spyOn(history, 'back').mockImplementation(() => undefined);

      component.isVerifyModalOpen = false;
      component.onPopstate();
      expect(component.isVerifyModalOpen).toBe(false);
      component.closeVerifyModal();
      expect(back).not.toHaveBeenCalled();

      component.isVerifyModalOpen = true;
      component.onPopstate();
      expect(component.isVerifyModalOpen).toBe(false);

      component.isVerifyModalOpen = true;
      component.closeVerifyModal();
      expect(component.isVerifyModalOpen).toBe(false);
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('ignores a verification requested while the cooldown is still locked', async () => {
      const verificationService = TestBed.inject(CredentialVerificationService);
      const getCheckKeys = jest.spyOn(verificationService, 'getCheckKeys');
      component.verifyLocked = true;

      await component.verifyCredential();

      expect(getCheckKeys).not.toHaveBeenCalled();
    });

    it('replaces pending timers instead of stacking them', () => {
      jest.useFakeTimers();

      (component as any).startVerifyResultTimer();
      const firstResult = (component as any).verifyResultTimer;
      (component as any).startVerifyResultTimer();
      expect((component as any).verifyResultTimer).not.toBe(firstResult);

      (component as any).startVerifyCooldown();
      const firstCooldown = (component as any).verifyCooldownTimer;
      (component as any).startVerifyCooldown();
      expect((component as any).verifyCooldownTimer).not.toBe(firstCooldown);

      jest.advanceTimersByTime(5000);

      expect(component.showVerifyResult).toBe(false);
      expect(component.verifyLocked).toBe(false);
      expect((component as any).verifyResultTimer).toBeNull();
      expect((component as any).verifyCooldownTimer).toBeNull();

      jest.useRealTimers();
    });

    it('cancels both pending timers on destroy', () => {
      jest.useFakeTimers();
      (component as any).startVerifyResultTimer();
      (component as any).startVerifyCooldown();
      component.showVerifyResult = true;
      component.verifyLocked = true;

      component.ngOnDestroy();
      jest.advanceTimersByTime(10000);

      expect(component.showVerifyResult).toBe(true);
      expect(component.verifyLocked).toBe(true);

      jest.useRealTimers();
    });
  });

  describe('keyboard handlers', () => {
    const press = (key: string, run: (event: KeyboardEvent) => void) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true });
      run(event);
      return event;
    };

    it('triggers the QR view from handleKeydown only for the qr action', () => {
      const qr = jest.spyOn(component, 'qrView').mockImplementation(() => undefined);

      expect(press('Enter', e => component.handleKeydown(e, 'qr')).defaultPrevented).toBe(true);
      press(' ', e => component.handleKeydown(e, 'qr'));
      expect(qr).toHaveBeenCalledTimes(2);

      qr.mockClear();
      expect(press('Enter', e => component.handleKeydown(e)).defaultPrevented).toBe(true);
      expect(press('Tab', e => component.handleKeydown(e, 'qr')).defaultPrevented).toBe(false);
      expect(qr).not.toHaveBeenCalled();
    });

    it('routes handleButtonKeydown to the detail action and ignores unknown ones', () => {
      const detail = jest.spyOn(component, 'openDetailModal').mockResolvedValue(undefined);
      const del = jest.spyOn(component, 'deleteVC').mockImplementation(() => undefined);

      press('Enter', e => component.handleButtonKeydown(e, 'detail'));
      expect(detail).toHaveBeenCalledTimes(1);

      detail.mockClear();
      const event = press('Enter', e => component.handleButtonKeydown(e, 'something-else'));
      expect(detail).not.toHaveBeenCalled();
      expect(del).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('updateDetailSections field assembly', () => {
    const infoFields = () =>
      component.detailViewSections$().find(s => s.section === 'vc-fields.title')?.fields ?? [];

    it('adds the format row when resolvable and drops the rows that resolve to empty', async () => {
      const displayService = TestBed.inject(CredentialDisplayService);
      (displayService.getFormatLabel as jest.Mock).mockReturnValue('SD-JWT VC');

      await (component as any).updateDetailSections(component.credentialInput$());
      expect(infoFields().some(f => f.label === 'vc-fields.credentialInfo.format')).toBe(true);

      await (component as any).updateDetailSections({
        ...component.credentialInput$(),
        issuer: {},
        lifeCycleStatus: undefined,
      } as any);
      expect(infoFields().some(f => f.label === 'vc-fields.credentialInfo.issuerId')).toBe(false);
      expect(infoFields().some(f => f.label === 'vc-fields.credentialInfo.status')).toBe(false);
    });
  });

  describe('updateLifeCycleStatus persistence failure', () => {
    it('logs the error and still emits the status change', () => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      jest
        .spyOn(walletService, 'updateCredentialStatus')
        .mockReturnValue(throwError(() => new Error('offline')));
      const emit = jest.spyOn(component.statusChanged, 'emit');

      (component as any).updateLifeCycleStatus('REVOKED');

      expect(error).toHaveBeenCalledWith('Failed to persist credential status', expect.any(Error));
      expect(emit).toHaveBeenCalledWith({ id: component.credentialInput$().id, status: 'REVOKED' });

      error.mockRestore();
    });
  });
});
