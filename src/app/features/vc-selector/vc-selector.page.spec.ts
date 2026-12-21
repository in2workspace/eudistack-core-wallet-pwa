import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, ActivatedRoute } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { EventEmitter } from '@angular/core';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { VcSelectorPage } from './vc-selector.page';
import { VerifiableCredential, CredentialStatus, Issuer, CredentialSubject, Mandate, Mandatee, Mandator, Power, LifeCycleStatus } from 'src/app/core/models/verifiable-credential';
import { Oid4vpEngineService } from 'src/app/core/protocol/oid4vp/oid4vp.engine.service';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { CredentialDecisionService } from 'src/app/core/services/credential-decision.service';
import { UserPreferencesService} from "../../shared/services/user-preferences.service";
import { AbandonedPresentationService } from './abandoned-presentation.service';

describe('VcSelectorPage', () => {
  let component: VcSelectorPage;
  let fixture: ComponentFixture<VcSelectorPage>;
  let mockRouter: jest.Mocked<Router>;
  let mockActivatedRoute: any;
  let mockTranslateService: jest.Mocked<TranslateService>;
  let mockAlertController: jest.Mocked<AlertController>;
  let mockAlert: any;
  let mockUserPrefs: any;
  let mockAbandonedPresentations: { wasAbandoned: jest.Mock };

  const mockMandatee: Mandatee = {
    id: 'mandatee1',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john.doe@example.com',
    employeeId: '',
    domain: '',
    ipAddress: ''
  };

  const mockMandator: Mandator = {
    organization: 'Test Organization',
    commonName: 'Test Org',
    serialNumber: 'SN123',
    country: 'ES',
    organizationIdentifier: ''
  };

  const mockPower: Power = {
    id: 'power1',
    action: 'sign',
    domain: 'financial',
    function: 'representative',
    type: 'legal'
  };

  const mockMandate: Mandate = {
    id: 'mandate1',
    mandatee: mockMandatee,
    mandator: mockMandator,
    power: [mockPower]
  };

  const mockCredentialSubject: CredentialSubject = {
    mandate: mockMandate
  };

  const mockIssuer: Issuer = {
    id: 'issuer1'
  };

  const mockExecutionResponse = {
    selectableVcList: [
      {
        '@context': ['https://www.w3.org/2018/credentials/v1'],
        id: 'vc1',
        type: ['VerifiableCredential', 'learcredential.employee.w3c.4'],
        issuer: mockIssuer,
        issuanceDate: '2024-01-01T00:00:00Z',
        validFrom: '2024-01-01T00:00:00Z',
        expirationDate: '2025-01-01T00:00:00Z',
        validUntil: '2025-01-01T00:00:00Z',
        credentialSubject: mockCredentialSubject,
        available_formats: ['jwt'],
        lifeCycleStatus: "VALID"
      },
      {
        '@context': ['https://www.w3.org/2018/credentials/v1'],
        id: 'vc2',
        type: ['VerifiableCredential', 'learcredential.employee.w3c.4'],
        issuer: mockIssuer,
        validFrom: '2024-02-01T00:00:00Z',
        validUntil: '2025-02-01T00:00:00Z',
        credentialSubject: {
          mandate: {
            id: 'mandate2',
            mandatee: {
              id: 'mandatee2',
              firstName: 'Jane',
              lastName: 'Smith',
              email: 'jane.smith@example.com',
            },
            mandator: mockMandator,
            power: [mockPower]
          }
        },
        lifeCycleStatus: "ISSUED"
      }
    ] as VerifiableCredential[],
    redirectUri: 'http://example.com/callback',
    state: 'test-state',
    nonce: 'test-nonce',
    clientId: 'https://client.example.com',
    dcqlQuery: 'mock-query',
    clientMetadata: {
      client_name: 'Test Client',
      'client_name#es': 'Cliente Test',
      logo_uri: 'https://light.logo',
      logo_dark_uri: 'https://dark.logo'
    }
  };

  const mockQueryParams = {
    executionResponse: JSON.stringify(mockExecutionResponse)
  };

    let mockOid4vpEngineService: jest.Mocked<Oid4vpEngineService>;
  let mockLoader: jest.Mocked<LoaderService>;
  let mockToast: jest.Mocked<ToastServiceHandler>;
  let mockCredentialDecisionService: { showTempMessage: jest.Mock };

  beforeEach(async () => {
    // Create mocks with Jest
    mockRouter = {
      navigate: jest.fn()
    } as any;

    mockTranslateService = {
      instant: jest.fn(),
      // Only exercised by the translate="no" shielding test below, which calls
      // fixture.detectChanges() and therefore triggers the `| translate` pipe on
      // sibling nodes (header-subtitle) — every other test in this spec never
      // renders the template, so TranslatePipe's dependencies were never needed
      // before (same mock shape as activity-detail.component.spec.ts).
      get: jest.fn((key: string) => of(key)),
      onLangChange: new EventEmitter<LangChangeEvent>(),
      onTranslationChange: new EventEmitter(),
      onDefaultLangChange: new EventEmitter(),
      currentLang: 'es'
    } as any;

    mockAlert = {
      present: jest.fn(),
      onDidDismiss: jest.fn(),
      dismiss: jest.fn()
    };

    mockAlertController = {
      create: jest.fn()
    } as any;

    // Mock ActivatedRoute
    mockActivatedRoute = {
      queryParams: of(mockQueryParams)
    };

      mockOid4vpEngineService = {
      buildVerifiablePresentationWithSelectedVCs: jest.fn().mockResolvedValue(undefined),
    } as any;

    mockLoader = {
      addLoadingProcess: jest.fn(),
      removeLoadingProcess: jest.fn(),
    } as any;

    mockToast = {
      showErrorAlertByTranslateLabel: jest.fn(),
    } as any;

    mockCredentialDecisionService = {
      showTempMessage: jest.fn(),
    };

    mockUserPrefs = {
      darkMode: jest.fn().mockReturnValue(false)
    };

    mockAbandonedPresentations = {
      wasAbandoned: jest.fn().mockReturnValue(false),
    };

    // Setup default return values
    mockAlert.onDidDismiss.mockResolvedValue({ role: 'ok' });
    mockAlertController.create.mockResolvedValue(mockAlert);

    await TestBed.configureTestingModule({
      imports: [VcSelectorPage],
      providers: [
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
        { provide: TranslateService, useValue: mockTranslateService },
        { provide: AlertController, useValue: mockAlertController },
        { provide: Oid4vpEngineService, useValue: mockOid4vpEngineService },
        { provide: CredentialDecisionService, useValue: mockCredentialDecisionService },
        { provide: LoaderService, useValue: mockLoader },
        { provide: ToastServiceHandler, useValue: mockToast },
        { provide: AbandonedPresentationService, useValue: mockAbandonedPresentations }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(VcSelectorPage);
    component = fixture.componentInstance;

    (component as any).userPrefs = mockUserPrefs;
    if (!(component as any).extractDomain) {
      (component as any).extractDomain = jest.fn().mockReturnValue('client.example.com');
    }
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('Constructor and initialization', () => {
    it('should process query params on initialization', () => {
      const getExecutionParamsSpy = jest.spyOn(VcSelectorPage.prototype as any, 'getExecutionParamsFromQueryParams');
      const formatCredListSpy = jest.spyOn(VcSelectorPage.prototype as any, 'formatCredList');
      const resetIsClickListSpy = jest.spyOn(VcSelectorPage.prototype as any, 'resetIsClickList');

      // Ara creem el component (després dels espies)
      fixture = TestBed.createComponent(VcSelectorPage);
      component = fixture.componentInstance;

      expect(getExecutionParamsSpy).toHaveBeenCalledWith(mockQueryParams);
      expect(formatCredListSpy).toHaveBeenCalled();
      expect(resetIsClickListSpy).toHaveBeenCalled();
    });
  });

  describe('getExecutionParamsFromQueryParams & Consent Data', () => {
    it('should parse execution response and set VCReply properties', () => {
      component.getExecutionParamsFromQueryParams(mockQueryParams);

      expect(component.executionResponse).toEqual(mockExecutionResponse);
      expect(component._VCReply.redirectUri).toBe('http://example.com/callback');
      expect(component._VCReply.state).toBe('test-state');
      expect(component._VCReply.nonce).toBe('test-nonce');
      expect(component._VCReply.clientId).toBe('https://client.example.com');
      expect(component._VCReply.dcqlQuery).toBe('mock-query');
      expect(component.clientName).toBe('Cliente Test');
      expect(component.clientLogo).toBe('https://dark.logo');
    });

    it('should keep the localized client_name in VCReply for the activity log', () => {
      component.getExecutionParamsFromQueryParams(mockQueryParams);

      expect(component._VCReply.clientName).toBe('Cliente Test');
    });

    it('should leave VCReply.clientName empty and show the domain when the verifier sends no client_name', () => {
      const { clientMetadata, ...withoutMetadata } = mockExecutionResponse;

      component.getExecutionParamsFromQueryParams({ executionResponse: JSON.stringify(withoutMetadata) });

      expect(component._VCReply.clientName).toBe('');
      expect(component.clientName).toBe('client.example.com');
    });
  });

  describe('returning to the selection through the history (EUD-415)', () => {
    const selectionUrl = '/tabs/vc-selector?executionResponse=request';
    const pageShow = (persisted: boolean) => ({ persisted }) as PageTransitionEvent;

    beforeEach(() => {
      Object.defineProperty(mockRouter, 'url', { configurable: true, value: selectionUrl });
    });

    it('IonViewWillEnter_AbandonedRequest_LeavesTheSelection', () => {
      // Arrange
      mockAbandonedPresentations.wasAbandoned.mockReturnValue(true);

      // Act
      component.ionViewWillEnter();

      // Assert
      expect(mockAbandonedPresentations.wasAbandoned).toHaveBeenCalledWith(selectionUrl);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    });

    it('IonViewWillEnter_LiveRequest_StaysOnTheSelection', () => {
      // Act
      component.ionViewWillEnter();

      // Assert
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('OnPageShow_RestoredFromCache_LeavesTheSelection', () => {
      // Act
      component.onPageShow(pageShow(true));

      // Assert
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    });

    it('OnPageShow_FreshLoad_StaysOnTheSelection', () => {
      // Act
      component.onPageShow(pageShow(false));

      // Assert
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });
  });

  describe('formatCredList', () => {
    it('should process credentials with proper mandate structure', () => {
      component.executionResponse = mockExecutionResponse;
      component.formatCredList();

      expect(component.credList).toHaveLength(1);
      expect(component.credList[0].id).toBe('vc1');

      // Verify mandate structure is preserved
      const credSubject = component.credList[0].credentialSubject as { mandate: Mandate };
      expect(credSubject.mandate.mandatee.firstName).toBe('John');
      expect(credSubject.mandate.mandator.organization).toBe('Test Organization');
      expect(credSubject.mandate.power[0].action).toBe('sign');
    });

    it('should exclude non-VALID credentials', () => {
      component.executionResponse = mockExecutionResponse;
      component.formatCredList();
      const ids = component.credList.map(c => c.id);
      expect(ids).toEqual(['vc1']);
    });

    it('should handle credentials without credentialSubject', () => {
      const executionResponseWithoutSubject = {
        selectableVcList: [
          {
            '@context': ['https://www.w3.org/2018/credentials/v1'],
            id: 'vc1',
            type: ['VerifiableCredential', 'learcredential.employee.w3c.4'],
            issuer: mockIssuer,
            validFrom: '2024-01-01T00:00:00Z',
            validUntil: '2025-01-01T00:00:00Z',
            lifeCycleStatus: "VALID"
          } as VerifiableCredential
        ]
      };
      component.executionResponse = executionResponseWithoutSubject;

      expect(() => component.formatCredList()).not.toThrow();
      expect(component.credList).toHaveLength(1);
    });
  });

  describe('resetIsClickList', () => {
    it('should initialize isClick array with false values', () => {
      component.credList = [
        {
          '@context': ['https://www.w3.org/2018/credentials/v1'],
          id: 'vc1',
          issuer: mockIssuer,
          issuanceDate: '2024-01-01T00:00:00Z',
          validFrom: '2024-01-01T00:00:00Z',
          expirationDate: '2025-01-01T00:00:00Z',
          validUntil: '2025-01-01T00:00:00Z',
          credentialSubject: mockCredentialSubject,
          lifeCycleStatus: "VALID",
          credentialStatus: {} as CredentialStatus,
        } as VerifiableCredential,
        {
          '@context': ['https://www.w3.org/2018/credentials/v1'],
          id: 'vc2',
          issuer: mockIssuer,
          issuanceDate: '2024-01-01T00:00:00Z',
          validFrom: '2024-01-01T00:00:00Z',
          expirationDate: '2025-01-01T00:00:00Z',
          validUntil: '2025-01-01T00:00:00Z',
          credentialSubject: mockCredentialSubject,
          lifeCycleStatus: "VALID",
          credentialStatus: {} as CredentialStatus,
        } as VerifiableCredential
      ];
      component.resetIsClickList();

      expect(component.isClick).toEqual([false, false]);
    });
  });

  describe('isClicked', () => {
    it('should return the correct click state for given index', () => {
      component.isClick = [true, false, true];

      expect(component.isClicked(0)).toBe(true);
      expect(component.isClicked(1)).toBe(false);
      expect(component.isClicked(2)).toBe(true);
    });
  });

  describe('selectCred', () => {
    it('should add credential to selected list and toggle click state', () => {
      const mockCred = {
        '@context': ['https://www.w3.org/2018/credentials/v1'],
        id: 'vc1',
        issuer: mockIssuer,
        issuanceDate: '2024-01-01T00:00:00Z',
        validFrom: '2024-01-01T00:00:00Z',
        expirationDate: '2025-01-01T00:00:00Z',
        validUntil: '2025-01-01T00:00:00Z',
        credentialSubject: mockCredentialSubject,
        lifeCycleStatus: "VALID",
        credentialStatus: {} as CredentialStatus,
      } as VerifiableCredential;
      component.isClick = [false, false];

      component.selectCred(mockCred, 0);

      expect(component.selCredList).toContain(mockCred);
      expect(component.isClick[0]).toBe(true);
    });
  });

  describe('sendCred', () => {
    let mockCred: VerifiableCredential;

    beforeEach(() => {
      mockCred = {
        '@context': ['https://www.w3.org/2018/credentials/v1'],
        id: 'vc1',
        issuer: mockIssuer,
        issuanceDate: '2024-01-01T00:00:00Z',
        validFrom: '2024-01-01T00:00:00Z',
        expirationDate: '2025-01-01T00:00:00Z',
        validUntil: '2025-01-01T00:00:00Z',
        credentialSubject: mockCredentialSubject,
        lifeCycleStatus: "VALID",
        credentialStatus: {} as CredentialStatus,
      } as VerifiableCredential;
    });

    //todo complete tests
    // it('should show confirmation alert', async () => {
    //   await component.sendCred(mockCred);

    //   expect(mockAlertController.create).toHaveBeenCalledWith({
    //     header: 'Translated text',
    //     buttons: [
    //       {
    //         text: 'Translated text',
    //         role: 'cancel',
    //       },
    //       {
    //         text: 'Translated text',
    //         role: 'ok',
    //       },
    //     ],
    //   });
    //   expect(mockAlert.present).toHaveBeenCalled();
    // });

    // it('should handle service error and show error message', async () => {
    //   const errorResponse = { status: 500 };
    //   mockWalletService.executeVC.mockReturnValue(throwError(() => errorResponse));
    //   const errorMessageSpy = jest.spyOn(component, 'errorMessage').mockImplementation();

    //   await component.sendCred(mockCred);

    //   expect(errorMessageSpy).toHaveBeenCalledWith(500);
    //   expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
    //   expect(component.selCredList).toEqual([]);
    // });

    it('should clear selected credentials on completion', async () => {
      await component.sendCred(mockCred);

      expect(component.selCredList).toEqual([]);
    });

    it('should navigate back to /tabs/credentials when building the presentation fails', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockRejectedValueOnce(new Error('boom'));

      await component.sendCred(mockCred);

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
      expect(component.selCredList).toEqual([]);
    });

    it('sendCred_presentationSent_returnsToTheListReplacingTheSelectionEntry', async () => {
      // Arrange
      mockAlert.onDidDismiss.mockResolvedValue({ role: 'ok' });

      // Act
      await component.sendCred(mockCred);

      // Assert
      expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    });

    it('sendCred_confirmationClosedByBack_sendsNothing', async () => {
      // Arrange
      mockAlert.onDidDismiss.mockResolvedValue({ role: 'cancel', data: { reason: 'back' } });

      // Act
      await component.sendCred(mockCred);

      // Assert
      expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).not.toHaveBeenCalled();
      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(component.selCredList).toEqual([]);
    });
  });

  describe('goBack', () => {
    it('goBack_called_returnsToTheListReplacingTheSelectionEntry', () => {
      // Act
      component.goBack();

      // Assert
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials'], { replaceUrl: true });
    });
  });

  // describe('errorMessage', () => {
  //   it('should show server error message for 5xx status codes', async () => {
  //     await component.errorMessage(500);

  //     expect(mockTranslateService.instant).toHaveBeenCalledWith('vc-selector.server-error-message');
  //     expect(mockAlertController.create).toHaveBeenCalled();
  //   });

  //   it('should show unauthorized message for 401 status code', async () => {
  //     await component.errorMessage(401);

  //     expect(mockTranslateService.instant).toHaveBeenCalledWith('vc-selector.unauthorized-message');
  //   });

  //   it('should show unauthorized message for 403 status code', async () => {
  //     await component.errorMessage(403);

  //     expect(mockTranslateService.instant).toHaveBeenCalledWith('vc-selector.credential-revoke-message');
  //   });

  //   it('should show bad request message for 4xx status codes', async () => {
  //     await component.errorMessage(400);

  //     expect(mockTranslateService.instant).toHaveBeenCalledWith('vc-selector.bad-request-error-message');
  //   });

  //   it('should show generic error message for other status codes', async () => {
  //     await component.errorMessage(0);

  //     expect(mockTranslateService.instant).toHaveBeenCalledWith('vc-selector.generic-error-message');
  //   });


  // });

  // AC-10 / NFR-S-142-08 (EUD-142, AD-3/AD-4): the requester name is credential-
  // provenance content and must never be handed to a translation engine nor left
  // translatable by the browser's page translation.
  describe('translate="no" shielding (AC-10, NFR-S-142-08)', () => {
    it('marks the requester name (header-title) as non-translatable', () => {
      component.clientName = 'Cliente Test';
      // credList rendering requires providers (HttpClient et al. via WalletService)
      // this spec's TestBed does not set up — irrelevant to this header-only assertion.
      component.credList = [];
      fixture.detectChanges();

      const title = fixture.nativeElement.querySelector('.header-title');
      expect(title.getAttribute('translate')).toBe('no');
      expect(title.textContent).toContain('Cliente Test');
    });
  });

  describe('updateScrollIndicator (mobile scroll indicator, M-02)', () => {
    const mockScrollElement = (overrides: Partial<{ scrollTop: number; scrollHeight: number; clientHeight: number }>) => ({
      scrollTop: 0,
      scrollHeight: 500,
      clientHeight: 500,
      ...overrides,
    });

    const setIonContent = (scrollElement: ReturnType<typeof mockScrollElement>) => {
      (component as any).ionContent = {
        getScrollElement: jest.fn().mockResolvedValue(scrollElement),
      };
    };

    it('marks content as not scrollable when it fits the viewport', async () => {
      setIonContent(mockScrollElement({ scrollHeight: 500, clientHeight: 500 }));

      await (component as any).updateScrollIndicator();

      expect(component.isScrollable).toBe(false);
    });

    it('computes thumb size and position when content overflows', async () => {
      setIonContent(mockScrollElement({ scrollTop: 300, scrollHeight: 1000, clientHeight: 400 }));

      await (component as any).updateScrollIndicator();

      expect(component.isScrollable).toBe(true);
      expect(component.thumbHeightPct).toBe(40);
      expect(component.thumbTopPct).toBe(30);
    });

    it('enforces a minimum thumb size for very long lists', async () => {
      setIonContent(mockScrollElement({ scrollTop: 0, scrollHeight: 5000, clientHeight: 50 }));

      await (component as any).updateScrollIndicator();

      expect(component.thumbHeightPct).toBe(12);
    });

    it('reuses the cached scroll element across calls instead of re-querying ion-content', async () => {
      setIonContent(mockScrollElement({ scrollHeight: 1000, clientHeight: 400 }));
      const getScrollElement = (component as any).ionContent.getScrollElement;

      await (component as any).updateScrollIndicator();
      await (component as any).updateScrollIndicator();

      expect(getScrollElement).toHaveBeenCalledTimes(1);
    });

    it('onContentScroll triggers a recompute', () => {
      const spy = jest.spyOn(component as any, 'updateScrollIndicator').mockResolvedValue(undefined);

      component.onContentScroll();

      expect(spy).toHaveBeenCalled();
    });

    it('onWindowResize triggers a recompute', () => {
      const spy = jest.spyOn(component as any, 'updateScrollIndicator').mockResolvedValue(undefined);

      component.onWindowResize();

      expect(spy).toHaveBeenCalled();
    });

    it('onEntranceAnimationEnd triggers a recompute', () => {
      const spy = jest.spyOn(component as any, 'updateScrollIndicator').mockResolvedValue(undefined);

      component.onEntranceAnimationEnd();

      expect(spy).toHaveBeenCalled();
    });

    it('does not throw and leaves isScrollable false when ion-content\'s native element is not ready yet', async () => {
      (component as any).ionContent = {
        getScrollElement: jest.fn().mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'apply')")),
      };

      await expect((component as any).updateScrollIndicator()).resolves.toBeUndefined();

      expect(component.isScrollable).toBe(false);
    });
  });

  describe('Component integration', () => {
    it('should handle full workflow from initialization to credential selection', () => {
      // Component should be initialized with query params
      expect(component._VCReply.redirectUri).toBe('http://example.com/callback');
      expect(component._VCReply.state).toBe('test-state');
      expect(component._VCReply.nonce).toBe('test-nonce');

      // Should have processed credentials
      expect(component.credList).toHaveLength(1);
      expect(component.isClick).toHaveLength(1);

      // Should be able to select credentials
      const credential = component.credList[0];
      component.selectCred(credential, 0);

      expect(component.selCredList).toContain(credential);
      expect(component.isClick[0]).toBe(true);
    });
  });
});
