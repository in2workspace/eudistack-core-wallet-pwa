import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AuthService } from 'src/app/core/services/auth.service';
import { EMPTY, of, throwError } from 'rxjs';
import { CredentialOfferExpiredError, Oid4vciError, UserCancelledByBackError } from 'src/app/core/models/error/Oid4vciError';
import { ModalController } from '@ionic/angular';
import { CredentialsPage } from './credentials.page';
import { VcViewComponent } from 'src/app/shared/components/vc-view/vc-view.component';
import { AuthorizationRequestService } from 'src/app/core/protocol/oid4vp/authorization-request.service';
import { CredentialCacheService } from 'src/app/shared/services/credential-cache.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { WalletService } from 'src/app/core/services/wallet.service';
import { CredentialPreviewBuilderService } from 'src/app/core/services/credential-preview-builder.service';
import { CredentialDecisionService } from 'src/app/core/services/credential-decision.service';
import { IssuerNotificationService } from 'src/app/core/services/issuer-notification.service';
import { IssuerMetadataCacheService } from 'src/app/core/services/issuer-metadata-cache.service';
import { ActivityService } from 'src/app/core/services/activity.service';
import { HapticService } from 'src/app/shared/services/haptic.service';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import { CredentialStatusCheckService } from 'src/app/core/services/credential-status-check.service';
import { ServerSessionDataService } from 'src/app/core/services/server-session-data.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import { CredentialVerificationService } from 'src/app/core/services/credential-verification.service';
import { CameraLogsService } from 'src/app/shared/services/camera-logs.service';
import { Oid4vciEngineService } from 'src/app/core/protocol/oid4vci/oid4vci.engine.service';
import { StorageService } from 'src/app/shared/services/storage.service';
import { UserPreferencesService } from 'src/app/shared/services/user-preferences.service';
import { VerifiableCredential } from 'src/app/core/models/verifiable-credential';
import { InvalidQrError } from 'src/app/core/protocol/oid4vp/authorization-request.service';

const mockModalController = {
  create: jest.fn().mockResolvedValue({
    present: jest.fn().mockResolvedValue(undefined),
    onWillDismiss: jest.fn().mockResolvedValue({ role: 'cancel', data: null }),
  }),
};

describe('CredentialsPage - verifiablePresentationFlow', () => {
  let mockAuth: { deviceUnavailable: jest.Mock };
  let component: CredentialsPage;
  let fixture: ComponentFixture<CredentialsPage>;
  let mockRouter: { navigate: jest.Mock };
  let mockAuthorizationRequestService: { parseAuthorizationRequestFromQr: jest.Mock };
  let mockCredentialCacheService: {
    getAll: jest.Mock;
    findCredentialsByDcqlQuery: jest.Mock;
    findCredentialsByScope: jest.Mock;
    status: jest.Mock;
    credentials: jest.Mock;
    snapshot: jest.Mock;
    patchStatus: jest.Mock;
    remove: jest.Mock;
    lastSyncAt: jest.Mock;
    syncing: jest.Mock;
    syncError: jest.Mock;
    uncheckedStatusIds: jest.Mock;
    markStatusUnchecked: jest.Mock;
    clearStatusUnchecked: jest.Mock;
  };
  let mockStatusCheck: { checkAll: jest.Mock; reapplyKnownRevocations: jest.Mock; rememberRevocation: jest.Mock };
  let mockSessionData: { refresh: jest.Mock };
  let mockDiscovery: { mode: jest.Mock };
  let mockWalletService: {
    refreshCredentials: jest.Mock;
    loadCredentialsForPresentation: jest.Mock;
    getAllVCs: jest.Mock;
    updateCredentialStatus: jest.Mock;
    deleteVC: jest.Mock;
  };
  let mockToastServiceHandler: {
    showErrorAlertByTranslateLabel: jest.Mock;
    showToast: jest.Mock;
    showErrorAlert: jest.Mock;
    renderSupportMessage: jest.Mock;
  };
  let mockHaptic: any;

  const mockValidVc: VerifiableCredential = { id: 'vc-valid', lifeCycleStatus: 'VALID' } as any;
  const mockRevokedVc: VerifiableCredential = { id: 'vc-revoked', lifeCycleStatus: 'REVOKED' } as any;

  // QR code without credential_offer_uri triggers the VP (authorization request) flow
  const vpQrCode = 'openid4vp://authorize?request_uri=http://example.com';

  // Mock auth request returned by parseAuthorizationRequestFromQr.
  // With dcqlQuery and scope both null, the flow falls back to getAll() for VC selection.
  const mockAuthRequest = {
    responseUri: 'http://example.com/callback',
    state: 'test-state',
    nonce: 'test-nonce',
    clientId: 'client-id',
    dcqlQuery: null,
    scope: null,
  };

  beforeEach(async () => {
    mockRouter = { navigate: jest.fn().mockResolvedValue(true) };

    mockAuthorizationRequestService = {
      parseAuthorizationRequestFromQr: jest.fn().mockResolvedValue(mockAuthRequest),
    };

    mockCredentialCacheService = {
      getAll: jest.fn().mockReturnValue([]),
      findCredentialsByDcqlQuery: jest.fn().mockReturnValue([]),
      findCredentialsByScope: jest.fn().mockReturnValue([]),
      status: jest.fn().mockReturnValue('loaded'),
      credentials: jest.fn().mockReturnValue([]),
      snapshot: jest.fn().mockReturnValue({ status: 'loaded', credentials: [] }),
      patchStatus: jest.fn(),
      remove: jest.fn(),
      lastSyncAt: jest.fn().mockReturnValue(null),
      syncing: jest.fn().mockReturnValue(false),
      syncError: jest.fn().mockReturnValue(null),
      uncheckedStatusIds: jest.fn().mockReturnValue(new Set<string>()),
      markStatusUnchecked: jest.fn(),
      clearStatusUnchecked: jest.fn(),
    };

    mockStatusCheck = {
      checkAll: jest.fn().mockResolvedValue(undefined),
      reapplyKnownRevocations: jest.fn(),
      rememberRevocation: jest.fn(),
    };
    mockSessionData = { refresh: jest.fn().mockResolvedValue(undefined) };
    mockDiscovery = { mode: jest.fn().mockReturnValue('server') };

    mockWalletService = {
      refreshCredentials: jest.fn().mockReturnValue(of([])),
      loadCredentialsForPresentation: jest.fn().mockReturnValue(of([])),
      getAllVCs: jest.fn().mockReturnValue(of([])),
      updateCredentialStatus: jest.fn().mockReturnValue(of(null)),
      deleteVC: jest.fn().mockReturnValue(of(null)),
    };

    mockToastServiceHandler = {
      showErrorAlertByTranslateLabel: jest.fn().mockReturnValue(of(undefined)),
      showToast: jest.fn(),
      showErrorAlert: jest.fn().mockReturnValue(of(undefined)),
      renderSupportMessage: jest.fn().mockImplementation((value: string) => value),
    };

    mockAuth = { deviceUnavailable: jest.fn().mockReturnValue(false) };

    TestBed.overrideComponent(CredentialsPage, {
      add: { providers: [{ provide: ModalController, useValue: mockModalController }] },
    });

    await TestBed.configureTestingModule({
      // TranslateModule.forRoot() only needed once the translate="no" shielding tests
      // below render app-vc-view, which transitively injects TranslateService — every
      // other test in this spec never renders the template.
      imports: [CredentialsPage, TranslateModule.forRoot()],
      providers: [
        { provide: Router, useValue: mockRouter },
        // EMPTY prevents the constructor's queryParams subscription from emitting synchronously,
        // which would trigger cdr.detectChanges() before Angular's view is initialized.
        { provide: ActivatedRoute, useValue: { queryParams: EMPTY } },
        { provide: AuthorizationRequestService, useValue: mockAuthorizationRequestService },
        { provide: CredentialCacheService, useValue: mockCredentialCacheService },
        { provide: ToastServiceHandler, useValue: mockToastServiceHandler },
        { provide: LoaderService, useValue: { addLoadingProcess: jest.fn(), removeLoadingProcess: jest.fn() } },
        { provide: WalletService, useValue: mockWalletService },
        { provide: StorageService, useValue: {} },
        { provide: CameraLogsService, useValue: { addCameraLog: jest.fn() } },
        { provide: CredentialPreviewBuilderService, useValue: { buildPreview: jest.fn() } },
        { provide: CredentialDecisionService, useValue: { showDecisionDialog: jest.fn(), showTempMessage: jest.fn() } },
        { provide: IssuerNotificationService, useValue: { notifyIssuer: jest.fn().mockReturnValue(of(null)) } },
        { provide: IssuerMetadataCacheService, useValue: { registerIssuance: jest.fn().mockResolvedValue(undefined) } },
        { provide: ActivityService, useValue: { log: jest.fn() } },
        { provide: HapticService, useValue: { notification: jest.fn(), impact: jest.fn().mockResolvedValue(undefined) } },
        { provide: CredentialVerificationService, useValue: { isRevoked: jest.fn().mockResolvedValue('not-revoked') } },
        { provide: CredentialStatusCheckService, useValue: mockStatusCheck },
        { provide: ServerSessionDataService, useValue: mockSessionData },
        { provide: WalletDiscoveryService, useValue: mockDiscovery },
        { provide: Oid4vciEngineService, useValue: { performOid4vciFlow: jest.fn() } },
        { provide: ModalController, useValue: mockModalController },
        // EUD-15 design §2.2: scanning is off while the session is not bound to its device.
        { provide: AuthService, useValue: mockAuth },
        // privacyBlur() is only exercised by the translate="no" shielding tests below,
        // which render the card-grid (app-vc-view needs it for [blurred]) — every other
        // test in this spec never renders the template.
        { provide: UserPreferencesService, useValue: { privacyBlur: jest.fn().mockReturnValue(false) } },
        // Likewise only needed once app-vc-view actually renders.
        {
          provide: CredentialDisplayService,
          useValue: {
            getCardFields: jest.fn().mockResolvedValue([]),
            getDisplayName: jest.fn().mockResolvedValue('Test Credential'),
            getFormatLabel: jest.fn().mockReturnValue(''),
            getDetailSections: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CredentialsPage);
    component = fixture.componentInstance;
    mockHaptic = TestBed.inject(HapticService);
  });

  describe('when no valid VCs are found (selectableVcList.length === 0 after filter)', () => {
    beforeEach(() => {
      // Only REVOKED VC → after filter, selectableVcList.length === 0
      mockCredentialCacheService.getAll.mockReturnValue([mockRevokedVc]);
    });

    it('should navigate to /tabs/credentials', fakeAsync(() => {
      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    }));

    it('should show error alert after navigation completes', fakeAsync(() => {
      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel)
        .toHaveBeenCalledWith('errors.no-credentials-available');
    }));

    it('should not navigate to /tabs/vc-selector', fakeAsync(() => {
      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalledWith(
        ['/tabs/vc-selector/'],
        expect.any(Object)
      );
    }));
  });

  describe('when at least one valid VC is found', () => {
    beforeEach(() => {
      // One VALID VC → selectableVcList.length === 1 after filter
      mockCredentialCacheService.getAll.mockReturnValue([mockValidVc]);
    });

    it('should navigate to /tabs/vc-selector', fakeAsync(() => {
      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/tabs/vc-selector/'],
        expect.objectContaining({ queryParams: expect.any(Object), replaceUrl: true })
      );
    }));
  });

  describe('when the credential load fails (status === error)', () => {
    beforeEach(() => {
      // loadCredentialsForPresentation completes but the store ends in 'error'
      mockCredentialCacheService.status.mockReturnValue('error');
      mockCredentialCacheService.getAll.mockReturnValue([mockValidVc]);
    });

    it('should show a load error, NOT "no credentials available"', fakeAsync(() => {
      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel)
        .toHaveBeenCalledWith('errors.loading-VCs');
      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel)
        .not.toHaveBeenCalledWith('errors.no-credentials-available');
    }));

    it('should not attempt to filter credentials or navigate to vc-selector', fakeAsync(() => {
      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockAuthorizationRequestService.parseAuthorizationRequestFromQr).not.toHaveBeenCalled();
      expect(mockRouter.navigate).not.toHaveBeenCalledWith(
        ['/tabs/vc-selector/'],
        expect.any(Object)
      );
    }));

    it('renders the load-error empty state as a real, clickable support link instead of the raw {{supportLink}} placeholder (regression)', () => {
      mockToastServiceHandler.renderSupportMessage.mockReturnValue(
        'There was an error loading credentials. Contact <a href="https://issues.example/new" target="_blank" rel="noopener noreferrer">the support team</a>.'
      );

      fixture.detectChanges();

      const subtitle = fixture.nativeElement.querySelector('.empty-state-subtitle');
      expect(subtitle.querySelector('a[href="https://issues.example/new"]')).toBeTruthy();
      expect(subtitle.textContent).not.toContain('{{supportLink}}');
    });
  });

  // AC-10 / NFR-S-142-08 / EC-09 (EUD-142, AD-4): the app-vc-view host itself is marked
  // non-translatable, reinforcing the component's own credential-card shielding — and
  // this must coexist with the privacy blur (EC-09: orthogonal, blur is CSS-only, never
  // touches translate state).
  describe('translate="no" shielding on the credential grid (AC-10, NFR-S-142-08, EC-09)', () => {
    it('marks the app-vc-view host as non-translatable', () => {
      mockCredentialCacheService.credentials.mockReturnValue([mockValidVc]);
      fixture.detectChanges();

      const host = fixture.nativeElement.querySelector('.card-grid app-vc-view');
      expect(host.getAttribute('translate')).toBe('no');
    });

    it('keeps the host non-translatable while the privacy blur is active (EC-09)', () => {
      // EC-09: blur is orthogonal CSS state on the card, not on translate — the two
      // must coexist without either one overriding the other.
      (TestBed.inject(UserPreferencesService).privacyBlur as unknown as jest.Mock).mockReturnValue(true);
      mockCredentialCacheService.credentials.mockReturnValue([mockValidVc]);
      fixture.detectChanges();

      const host = fixture.nativeElement.querySelector('.card-grid app-vc-view');
      expect(host.getAttribute('translate')).toBe('no');
      const vcView = fixture.debugElement.query(By.directive(VcViewComponent)).componentInstance as VcViewComponent;
      expect(vcView.blurred()).toBe(true);
    });
  });

  describe('ionViewWillEnter — display refresh guard (avoids overlap with protocol flows)', () => {
    function stubCdrAndSpyRefresh(): jest.SpyInstance {
      jest.spyOn(
        (component as unknown as { cdr: { detectChanges: () => void } }).cdr,
        'detectChanges'
      ).mockImplementation();
      return jest.spyOn(
        component as unknown as { refreshForDisplay: () => void },
        'refreshForDisplay'
      ).mockImplementation();
    }

    it('refreshes for display when no protocol flow is pending', () => {
      const refreshSpy = stubCdrAndSpyRefresh();

      component.ionViewWillEnter();

      expect(refreshSpy).toHaveBeenCalledTimes(1);
    });

    it('does NOT refresh for display while the session attestations are loading', () => {
      const refreshSpy = stubCdrAndSpyRefresh();
      mockCredentialCacheService.syncing.mockReturnValue(true);

      component.ionViewWillEnter();

      expect(refreshSpy).not.toHaveBeenCalled();
    });

    it('does NOT refresh for display when the session attestations could not be loaded', () => {
      const refreshSpy = stubCdrAndSpyRefresh();
      mockCredentialCacheService.syncError.mockReturnValue('initial');

      component.ionViewWillEnter();

      expect(refreshSpy).not.toHaveBeenCalled();
    });

    it('does NOT refresh for display when a VP authorization request is pending', () => {
      const refreshSpy = stubCdrAndSpyRefresh();
      (component as unknown as { authorizationRequest: string }).authorizationRequest =
        'openid4vp://authorize?request_uri=x';

      component.ionViewWillEnter();

      expect(refreshSpy).not.toHaveBeenCalled();
    });

    it('does NOT refresh for display when a credential offer is pending', () => {
      const refreshSpy = stubCdrAndSpyRefresh();
      component.credentialOfferUri = 'openid-credential-offer://x';

      component.ionViewWillEnter();

      expect(refreshSpy).not.toHaveBeenCalled();
    });
  });

  describe('runPendingProtocolFlow — waits for the tab to be visible', () => {
    let activationFlow: jest.SpyInstance;

    function setVisibility(state: 'visible' | 'hidden'): void {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    }

    beforeEach(() => {
      activationFlow = jest
        .spyOn(component as unknown as { credentialActivationFlow: () => void }, 'credentialActivationFlow')
        .mockImplementation();
      component.credentialOfferUri = 'https://issuer.example/credential-offer/abc';
    });

    afterEach(() => setVisibility('visible'));

    it('starts the offer flow immediately when the tab is visible', () => {
      setVisibility('visible');

      (component as any).runPendingProtocolFlow();

      expect(activationFlow).toHaveBeenCalledWith('https://issuer.example/credential-offer/abc');
    });

    it('does not start the offer flow while the tab is hidden', () => {
      setVisibility('hidden');

      (component as any).runPendingProtocolFlow();

      expect(activationFlow).not.toHaveBeenCalled();
    });

    it('starts the offer flow once when the hidden tab becomes visible', () => {
      setVisibility('hidden');
      (component as any).runPendingProtocolFlow();

      setVisibility('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange'));

      expect(activationFlow).toHaveBeenCalledTimes(1);
    });

    it('keeps waiting when visibility changes but the tab is still hidden', () => {
      setVisibility('hidden');
      (component as any).runPendingProtocolFlow();

      document.dispatchEvent(new Event('visibilitychange'));

      expect(activationFlow).not.toHaveBeenCalled();
    });

    it('does not start the flow twice when a second request arrives while hidden', () => {
      setVisibility('hidden');
      (component as any).runPendingProtocolFlow();
      (component as any).runPendingProtocolFlow();

      setVisibility('visible');
      document.dispatchEvent(new Event('visibilitychange'));

      expect(activationFlow).toHaveBeenCalledTimes(1);
    });
  });

  describe('credentialActivationFlow — engine failures (credential_offer_expired)', () => {
    let performOid4vciFlow: jest.Mock;

    beforeEach(() => {
      performOid4vciFlow = TestBed.inject(Oid4vciEngineService).performOid4vciFlow as jest.Mock;
    });

    it('does not stack the generic "failed QR" alert over the engine\'s specific one', fakeAsync(() => {
      performOid4vciFlow.mockRejectedValue(new CredentialOfferExpiredError());

      (component as any).credentialActivationFlow('https://issuer.example/credential-offer/abc');
      tick(1000);

      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).not.toHaveBeenCalled();
    }));

    it('still returns to the credentials list after an engine failure', fakeAsync(() => {
      performOid4vciFlow.mockRejectedValue(new CredentialOfferExpiredError());

      (component as any).credentialActivationFlow('https://issuer.example/credential-offer/abc');
      tick(1000);

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    }));

    it('flowEngine_txCodeClosedByBack_staysSilentAndDoesNotNavigate', fakeAsync(() => {
      // Arrange
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      performOid4vciFlow.mockRejectedValue(new UserCancelledByBackError());

      // Act
      (component as any).credentialActivationFlow('https://issuer.example/credential-offer/abc');
      tick(1000);

      // Assert
      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).not.toHaveBeenCalled();
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));

    it('flowEngine_txCodeCancelledWithItsButton_staysSilentAndReturnsToTheList', fakeAsync(() => {
      // Arrange
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      performOid4vciFlow.mockRejectedValue(new Oid4vciError('User cancelled tx_code entry', { code: 'user_cancelled' }));

      // Act
      (component as any).credentialActivationFlow('https://issuer.example/credential-offer/abc');
      tick(1000);

      // Assert
      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).not.toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    }));

    it('keeps the generic alert for failures after the engine (e.g. finalize)', fakeAsync(() => {
      performOid4vciFlow.mockResolvedValue({ credentialResponseWithStatus: { statusCode: 202 } });
      (mockWalletService as unknown as { finalizeCredentialIssuance: jest.Mock }).finalizeCredentialIssuance =
        jest.fn().mockReturnValue(throwError(() => new Error('finalize failed')));

      (component as any).credentialActivationFlow('https://issuer.example/credential-offer/abc');
      tick(1000);

      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).toHaveBeenCalledWith('errors.failed-qr-process');
    }));
  });

  describe('on-demand synchronization', () => {
    it('handleRefresh synchronizes with the service and completes the refresher', async () => {
      // Arrange
      const complete = jest.fn();

      // Act
      await component.handleRefresh({ target: { complete } });

      // Assert
      expect(mockSessionData.refresh).toHaveBeenCalledTimes(1);
      expect(mockWalletService.refreshCredentials).not.toHaveBeenCalled();
      expect(complete).toHaveBeenCalledTimes(1);
    });

    it('syncNow only reloads the local copy in browser mode', async () => {
      // Arrange
      mockDiscovery.mode.mockReturnValue('browser');

      // Act
      await component.syncNow();

      // Assert
      expect(mockSessionData.refresh).not.toHaveBeenCalled();
      expect(mockWalletService.refreshCredentials).toHaveBeenCalledTimes(1);
    });

    it('shows "updating" in the header while synchronizing and the time of the last synchronization otherwise', () => {
      // Arrange
      mockCredentialCacheService.syncing.mockReturnValue(true);
      fixture.detectChanges();

      // Act + Assert
      const header = fixture.nativeElement.querySelector('.list-header__sync');
      expect(header.textContent).toContain('credentials.sync.updating');
    });

    it('shows the time of the last successful synchronization', () => {
      // Arrange
      mockCredentialCacheService.lastSyncAt.mockReturnValue(new Date('2026-11-10T10:42:00'));

      // Act
      fixture.detectChanges();

      // Assert
      const header = fixture.nativeElement.querySelector('.list-header__sync');
      expect(header.textContent).toContain('credentials.sync.updated-at');
    });

    it('keeps the list and shows the stale notice with a retry when a later synchronization fails', () => {
      // Arrange
      mockCredentialCacheService.credentials.mockReturnValue([mockValidVc]);
      mockCredentialCacheService.syncError.mockReturnValue('refresh');

      // Act
      fixture.detectChanges();

      // Assert
      expect(fixture.nativeElement.querySelector('.sync-notice')).toBeTruthy();
      expect(fixture.nativeElement.querySelectorAll('app-vc-view').length).toBe(1);
    });

    it('shows no stale notice when the synchronization went well', () => {
      // Arrange
      mockCredentialCacheService.credentials.mockReturnValue([mockValidVc]);

      // Act
      fixture.detectChanges();

      // Assert
      expect(fixture.nativeElement.querySelector('.sync-notice')).toBeNull();
    });

    it('shows the load error with a retry, and no list, when the session could not load its attestations', () => {
      // Arrange
      mockCredentialCacheService.syncError.mockReturnValue('initial');
      mockCredentialCacheService.status.mockReturnValue('error');

      // Act
      fixture.detectChanges();

      // Assert
      expect(fixture.nativeElement.querySelector('.empty-state[role="alert"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.sync-notice')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('app-vc-view').length).toBe(0);
    });
  });

  describe('filters', () => {
    const employee = { id: 'a', name: 'Employee', lifeCycleStatus: 'VALID', issuer: { id: 'i1', organization: 'Acme' } } as any;
    const machine = { id: 'b', name: 'Machine', lifeCycleStatus: 'REVOKED', issuer: { id: 'i2', organization: 'Globex' } } as any;

    beforeEach(() => {
      mockCredentialCacheService.credentials.mockReturnValue([employee, machine]);
    });

    it('lists every credential when no filter is set', () => {
      expect(component.filteredList()).toEqual([employee, machine]);
      expect(component.filtersActive()).toBe(false);
    });

    it('offers the types and issuers of the list', () => {
      expect(component.typeOptions()).toEqual(['Employee', 'Machine']);
      expect(component.issuerOptions()).toEqual(['Acme', 'Globex']);
    });

    it('combines the filters', () => {
      component.setFilter('type', 'Employee');
      component.setStatusFilter('REVOKED');

      expect(component.filteredList()).toEqual([]);
      expect(component.filtersActive()).toBe(true);
    });

    it('shows "no results" with a way to clear the filters when none matches', () => {
      component.setFilter('issuer', 'Acme');
      component.setStatusFilter('REVOKED');

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.empty-state-subtitle').textContent)
        .toContain('credentials.filters.no-results');
      expect(fixture.nativeElement.querySelectorAll('app-vc-view').length).toBe(0);
    });

    it('renders one pill per filter and marks the ones in use', () => {
      component.setFilter('issuer', 'Acme');

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('app-filter-select').length).toBe(3);
      expect(fixture.nativeElement.querySelectorAll('button.filter').length).toBe(3);
      expect(fixture.nativeElement.querySelectorAll('.filter--active').length).toBe(1);
      expect(fixture.nativeElement.querySelector('.filters__clear')).toBeTruthy();
    });

    it('shows no "clear" button while no filter is in use', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.filters__clear')).toBeNull();
    });

    it('names the types after the display names the cards show', async () => {
      const display = TestBed.inject(CredentialDisplayService) as unknown as { getDisplayName: jest.Mock };
      display.getDisplayName.mockImplementation(async (cred: VerifiableCredential) =>
        cred.id === 'a' ? 'Credencial de empleado' : 'Credencial de máquina');

      await component['loadTypeNames']([employee, machine]);

      expect(component.typeOptions()).toEqual(['Credencial de empleado', 'Credencial de máquina']);
      component.setFilter('type', 'Credencial de máquina');
      expect(component.filteredList()).toEqual([machine]);
    });

    it('falls back to the raw type when the display name cannot be resolved', async () => {
      const display = TestBed.inject(CredentialDisplayService) as unknown as { getDisplayName: jest.Mock };
      display.getDisplayName.mockRejectedValue(new Error('no metadata'));

      await component['loadTypeNames']([employee, machine]);

      expect(component.typeOptions()).toEqual(['Employee', 'Machine']);
    });

    it('setStatusFilter accepts only the statuses of the product', () => {
      component.setStatusFilter('REVOKED');
      expect(component.filters().status).toBe('REVOKED');

      component.setStatusFilter('REVOKD');
      expect(component.filters().status).toBe('');
    });

    it('setStatusFilter with nothing removes the status filter', () => {
      component.setStatusFilter('EXPIRED');

      component.setStatusFilter(null);

      expect(component.filters().status).toBe('');
    });

    it('clearFilters brings back the full list', () => {
      component.setFilter('type', 'Machine');

      component.clearFilters();

      expect(component.filteredList()).toEqual([employee, machine]);
      expect(component.filtersActive()).toBe(false);
    });
  });

  describe('formatSyncTime', () => {
    const at = new Date(2026, 10, 10, 15, 42);

    it('uses the 24 hour format in Spanish', () => {
      TestBed.inject(TranslateService).use('es');

      expect(component.formatSyncTime(at)).toMatch(/15:42/);
      expect(component.formatSyncTime(at)).not.toMatch(/[AP]M/i);
    });

    it('uses the 12 hour format in English', () => {
      TestBed.inject(TranslateService).use('en');

      expect(component.formatSyncTime(at)).toMatch(/3:42\s?PM/i);
    });

    it('returns nothing without a synchronization', () => {
      expect(component.formatSyncTime(null)).toBe('');
    });
  });

  describe('vcDelete', () => {
    it('does not log the activity and tells the user when the service cannot delete the credential', () => {
      // Arrange
      mockWalletService.deleteVC.mockReturnValue(throwError(() => new Error('service down')));
      const activity = TestBed.inject(ActivityService) as unknown as { log: jest.Mock };

      // Act
      component.vcDelete(mockValidVc);

      // Assert
      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).toHaveBeenCalledWith('errors.delete-credential');
      expect(activity.log).not.toHaveBeenCalled();
      expect(mockToastServiceHandler.showToast).not.toHaveBeenCalledWith('vc-view.delete-success');
    });

    it('logs the activity and confirms when the credential is deleted', () => {
      // Arrange
      const activity = TestBed.inject(ActivityService) as unknown as { log: jest.Mock };

      // Act
      component.vcDelete({ ...mockValidVc, name: 'Employee' } as VerifiableCredential);

      // Assert
      expect(activity.log).toHaveBeenCalledWith('deleted', 'Employee', '');
      expect(mockToastServiceHandler.showToast).toHaveBeenCalledWith('vc-view.delete-success');
    });
  });

  describe('startScan', () => {
    it('should trigger an impact haptic and navigate to the scan tab', () => {
      // Act
      component.startScan();

      // Assert
      expect(mockHaptic.impact).toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/scan']);
    });

    it('does nothing while the session is not bound to its device (EUD-15 design §2.2)', () => {
      mockAuth.deviceUnavailable.mockReturnValue(true);

      component.startScan();

      expect(component.scanDisabled()).toBe(true);
      expect(mockRouter.navigate).not.toHaveBeenCalledWith(['/tabs/scan']);
    });
  });

  describe('handleContentExecutionError', () => {
    it('should show the failed-qr toast and navigate back to /tabs/credentials after 1s', fakeAsync(() => {
      // Arrange
      jest.spyOn(console, 'error').mockImplementation(() => undefined);

      // Act
      (component as unknown as { handleContentExecutionError: (e: Error) => void })
        .handleContentExecutionError(new Error('boom'));
      tick(1000);

      // Assert
      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).toHaveBeenCalledWith('errors.failed-qr-process');
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    }));
  });

  // Revocation must survive a list refresh: the backend may still report the credential
  // as VALID, so the page remembers locally-confirmed revocations and re-applies them.
  describe('onCredentialStatusChanged', () => {
    it('patches the cache and only remembers a revocation', () => {
      component.onCredentialStatusChanged({ id: 'vc-1', status: 'REVOKED' });
      expect(mockCredentialCacheService.patchStatus).toHaveBeenCalledWith('vc-1', 'REVOKED');
      expect(mockStatusCheck.rememberRevocation).toHaveBeenCalledWith('vc-1');

      component.onCredentialStatusChanged({ id: 'vc-2', status: 'EXPIRED' });
      expect(mockStatusCheck.rememberRevocation).not.toHaveBeenCalledWith('vc-2');
    });
  });

  describe('credentialActivationFlow — user decision (OID4VCI)', () => {
    const flowResult = (overrides: Record<string, unknown> = {}) =>
      ({
        credentialConfigurationId: 'doctorid.sd.1',
        format: 'dc+sd-jwt',
        issuerMetadata: {
          credentialIssuer: 'https://issuer.example',
          notification_endpoint: 'https://issuer.example/notify',
          credential_configurations_supported: {
            'doctorid.sd.1': {
              format: 'dc+sd-jwt',
              credential_metadata: {
                display: [{ name: 'Carné colegial', locale: 'es' }],
                claims: [],
              },
            },
          },
        },
        tokenResponse: { access_token: 'at-123' },
        credentialResponseWithStatus: {
          statusCode: 200,
          credentialResponse: { credentials: [{ credential: 'jwt' }], notification_id: 'n-1' },
        },
        ...overrides,
      }) as any;

    let engine: any;
    let decision: any;
    let wallet: any;
    let notifications: any;
    let activity: any;

    beforeEach(() => {
      engine = TestBed.inject(Oid4vciEngineService) as any;
      decision = TestBed.inject(CredentialDecisionService) as any;
      wallet = TestBed.inject(WalletService) as any;
      wallet.finalizeCredentialIssuance = jest.fn().mockReturnValue(of(undefined));
      notifications = TestBed.inject(IssuerNotificationService) as any;
      activity = TestBed.inject(ActivityService) as any;
    });

    it('saves a deferred (202) credential without asking the user', fakeAsync(() => {
      engine.performOid4vciFlow.mockResolvedValue(
        flowResult({ credentialResponseWithStatus: { statusCode: 202, credentialResponse: {} } })
      );

      (component as any).credentialActivationFlow('offer-uri');
      tick();

      expect(wallet.finalizeCredentialIssuance).toHaveBeenCalled();
      expect(decision.showDecisionDialog).not.toHaveBeenCalled();
    }));

    it('finalises, notifies the issuer and logs the activity when the user accepts', fakeAsync(() => {
      engine.performOid4vciFlow.mockResolvedValue(flowResult());
      decision.showDecisionDialog.mockResolvedValue('ACCEPTED');

      (component as any).credentialActivationFlow('offer-uri');
      tick();

      expect(wallet.finalizeCredentialIssuance).toHaveBeenCalled();
      expect(notifications.notifyIssuer).toHaveBeenCalledWith(
        'https://issuer.example/notify',
        'at-123',
        'n-1',
        'credential_accepted',
        'Credential accepted by user'
      );
      expect(decision.showTempMessage).toHaveBeenCalledWith('home.ok-msg');
      expect(activity.log).toHaveBeenCalledWith(
        'issued',
        'Carné colegial',
        'https://issuer.example'
      );
    }));

    it('notifies a deletion on rejection and a failure on timeout', fakeAsync(() => {
      engine.performOid4vciFlow.mockResolvedValue(flowResult());
      decision.showDecisionDialog.mockResolvedValue('REJECTED');

      (component as any).credentialActivationFlow('offer-uri');
      tick();

      expect(notifications.notifyIssuer).toHaveBeenCalledWith(
        'https://issuer.example/notify',
        'at-123',
        'n-1',
        'credential_deleted',
        'User rejected credential'
      );
      expect(decision.showTempMessage).toHaveBeenCalledWith('home.rejected-msg', 'error');

      decision.showDecisionDialog.mockResolvedValue('TIMEOUT');
      (component as any).credentialActivationFlow('offer-uri');
      tick();

      expect(notifications.notifyIssuer).toHaveBeenCalledWith(
        'https://issuer.example/notify',
        'at-123',
        'n-1',
        'credential_failure',
        'Timeout waiting for user decision'
      );
    }));

    it('credentialActivationFlow_reviewClosedByBack_rejectsNotifiesTheIssuerAndStaysWhereTheHolderWent', fakeAsync(() => {
      // Arrange
      engine.performOid4vciFlow.mockResolvedValue(flowResult());
      decision.showDecisionDialog.mockResolvedValue('REJECTED_BY_BACK');

      // Act
      (component as any).credentialActivationFlow('offer-uri');
      tick();

      // Assert
      expect(wallet.finalizeCredentialIssuance).not.toHaveBeenCalled();
      expect(notifications.notifyIssuer).toHaveBeenCalledWith(
        'https://issuer.example/notify',
        'at-123',
        'n-1',
        'credential_deleted',
        'User rejected credential'
      );
      expect(decision.showTempMessage).toHaveBeenCalledWith('home.rejected-msg', 'error');
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));

    it('credentialActivationFlow_reviewRejectedWithItsButton_returnsToTheListReplacingTheEntry', fakeAsync(() => {
      // Arrange
      engine.performOid4vciFlow.mockResolvedValue(flowResult());
      decision.showDecisionDialog.mockResolvedValue('REJECTED');

      // Act
      (component as any).credentialActivationFlow('offer-uri');
      tick();

      // Assert
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    }));

    it('credentialActivationFlow_reviewClosedByBackWithoutIssuerNotifications_showsTheRejectionWithoutNotifying', fakeAsync(() => {
      // Arrange
      engine.performOid4vciFlow.mockResolvedValue(
        flowResult({ issuerMetadata: { credentialIssuer: 'https://issuer.example', credential_configurations_supported: {} } })
      );
      decision.showDecisionDialog.mockResolvedValue('REJECTED_BY_BACK');

      // Act
      (component as any).credentialActivationFlow('offer-uri');
      tick();

      // Assert
      expect(notifications.notifyIssuer).not.toHaveBeenCalled();
      expect(decision.showTempMessage).toHaveBeenCalledWith('home.rejected-msg', 'error');
    }));

    it('credentialActivationFlow_reviewClosedByBackAndIssuerNotificationFails_stillShowsTheRejection', fakeAsync(() => {
      // Arrange
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      engine.performOid4vciFlow.mockResolvedValue(flowResult());
      decision.showDecisionDialog.mockResolvedValue('REJECTED_BY_BACK');
      notifications.notifyIssuer.mockReturnValue(throwError(() => new Error('notify down')));

      // Act
      (component as any).credentialActivationFlow('offer-uri');
      tick();

      // Assert
      expect(decision.showTempMessage).toHaveBeenCalledWith('home.rejected-msg', 'error');
      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).not.toHaveBeenCalled();
      error.mockRestore();
    }));

    it('does not break the issuance when the issuer notification fails', fakeAsync(() => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      engine.performOid4vciFlow.mockResolvedValue(flowResult());
      decision.showDecisionDialog.mockResolvedValue('ACCEPTED');
      notifications.notifyIssuer.mockReturnValue(throwError(() => new Error('notify down')));

      (component as any).credentialActivationFlow('offer-uri');
      tick();

      expect(decision.showTempMessage).toHaveBeenCalledWith('home.ok-msg');
      error.mockRestore();
    }));
  });

  describe('verifiablePresentationFlow — credential selection strategy', () => {
    it('filters by the DCQL query when present and by scope otherwise', fakeAsync(() => {
      mockAuthorizationRequestService.parseAuthorizationRequestFromQr.mockResolvedValue({
        ...mockAuthRequest,
        dcqlQuery: { credentials: [{ id: 'q1', format: 'dc+sd-jwt' }] },
      });
      mockCredentialCacheService.findCredentialsByDcqlQuery.mockReturnValue([mockValidVc]);

      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockCredentialCacheService.findCredentialsByDcqlQuery).toHaveBeenCalled();
      expect(mockCredentialCacheService.getAll).not.toHaveBeenCalled();

      mockAuthorizationRequestService.parseAuthorizationRequestFromQr.mockResolvedValue({
        ...mockAuthRequest,
        scope: 'doctorid',
      });
      mockCredentialCacheService.findCredentialsByScope.mockReturnValue([mockValidVc]);

      (component as any).verifiablePresentationFlow(vpQrCode);
      tick();

      expect(mockCredentialCacheService.findCredentialsByScope).toHaveBeenCalledWith('doctorid');
    }));
  });

  describe('handleContentExecutionError', () => {
    it('uses the invalid-qr label, and stays silent when asked not to notify', fakeAsync(() => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);

      (component as any).handleContentExecutionError(new InvalidQrError('bad qr'));
      tick(1000);
      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).toHaveBeenCalledWith(
        'errors.invalid-qr'
      );

      mockToastServiceHandler.showErrorAlertByTranslateLabel.mockClear();
      (component as any).handleContentExecutionError(new Error('quiet'), false);
      tick(1000);

      expect(mockToastServiceHandler.showErrorAlertByTranslateLabel).not.toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    }));
  });

  describe('single-use offers and requests (EUD-415)', () => {
    const OFFER = 'https://issuer.example/credential-offer/abc';
    const REQUEST = 'openid4vp://authorize?request_uri=http://verifier.example/request/1';
    let activationFlow: jest.SpyInstance;
    let presentationFlow: jest.SpyInstance;

    beforeEach(() => {
      activationFlow = jest
        .spyOn(component as unknown as { sameDeviceVcActivationFlow: () => void }, 'sameDeviceVcActivationFlow')
        .mockImplementation();
      presentationFlow = jest
        .spyOn(component as unknown as { verifiablePresentationFlow: () => void }, 'verifiablePresentationFlow')
        .mockImplementation();
      jest.spyOn(console, 'info').mockImplementation(() => undefined);
    });

    const start = (): void => (component as any).startPendingProtocolFlow();

    it('startPendingProtocolFlow_offerInTheUrl_removesTheParamsReplacingTheHistoryEntry', () => {
      // Arrange
      component.credentialOfferUri = OFFER;

      // Act
      start();

      // Assert
      expect(mockRouter.navigate).toHaveBeenCalledWith([], expect.objectContaining({
        queryParams: { credentialOfferUri: null, credential_offer_uri: null, authorizationRequest: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }));
      expect(activationFlow).toHaveBeenCalledWith(OFFER);
    });

    it('startPendingProtocolFlow_requestInTheUrl_removesTheParamsAndStartsThePresentation', () => {
      // Arrange
      (component as any).authorizationRequest = REQUEST;

      // Act
      start();

      // Assert
      expect(mockRouter.navigate).toHaveBeenCalledWith([], expect.objectContaining({ replaceUrl: true }));
      expect(presentationFlow).toHaveBeenCalledWith(REQUEST);
      expect(activationFlow).not.toHaveBeenCalled();
    });

    it('startPendingProtocolFlow_sameOfferReceivedAgain_doesNotRunItTwice', () => {
      // Arrange
      component.credentialOfferUri = OFFER;
      start();

      // Act
      start();

      // Assert
      expect(activationFlow).toHaveBeenCalledTimes(1);
    });

    it('startPendingProtocolFlow_sameRequestReceivedAgain_doesNotRunItTwice', () => {
      // Arrange
      (component as any).authorizationRequest = REQUEST;
      start();

      // Act
      start();

      // Assert
      expect(presentationFlow).toHaveBeenCalledTimes(1);
    });

    it('startPendingProtocolFlow_usedOfferReceivedAgain_stillRemovesTheParamsFromTheUrl', () => {
      // Arrange
      component.credentialOfferUri = OFFER;
      start();
      mockRouter.navigate.mockClear();

      // Act
      start();

      // Assert
      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate).toHaveBeenCalledWith([], expect.objectContaining({ replaceUrl: true }));
    });

    it('startPendingProtocolFlow_differentOfferAfterAUsedOne_runsIt', () => {
      // Arrange
      component.credentialOfferUri = OFFER;
      start();
      component.credentialOfferUri = 'https://issuer.example/credential-offer/other';

      // Act
      start();

      // Assert
      expect(activationFlow).toHaveBeenCalledTimes(2);
      expect(activationFlow).toHaveBeenLastCalledWith('https://issuer.example/credential-offer/other');
    });

    it('startPendingProtocolFlow_noOfferNorRequest_doesNothing', () => {
      // Act
      start();

      // Assert
      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(activationFlow).not.toHaveBeenCalled();
      expect(presentationFlow).not.toHaveBeenCalled();
    });
  });
});
