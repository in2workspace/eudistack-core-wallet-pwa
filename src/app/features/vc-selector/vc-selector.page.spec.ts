import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, ActivatedRoute } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { EventEmitter } from '@angular/core';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { defer, of } from 'rxjs';
import { VcSelectorPage } from './vc-selector.page';
import { VerifiableCredential, CredentialStatus, Issuer, CredentialSubject, Mandate, Mandatee, Mandator, Power, LifeCycleStatus } from 'src/app/core/models/verifiable-credential';
import { Oid4vpEngineService } from 'src/app/core/protocol/oid4vp/oid4vp.engine.service';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { CredentialDecisionService } from 'src/app/core/services/credential-decision.service';
import { UserPreferencesService} from "../../shared/services/user-preferences.service";
import { PendingPresentationRequest, PresentationRequestStore } from 'src/app/core/protocol/oid4vp/presentation-request.store';
import { CredentialCacheService } from 'src/app/shared/services/credential-cache.service';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';

describe('VcSelectorPage', () => {
  let component: VcSelectorPage;
  let fixture: ComponentFixture<VcSelectorPage>;
  let mockRouter: jest.Mocked<Router>;
  let mockActivatedRoute: any;
  let mockTranslateService: jest.Mocked<TranslateService>;
  let mockAlertController: jest.Mocked<AlertController>;
  let mockAlert: any;
  let mockUserPrefs: any;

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

  let store: PresentationRequestStore;
  let mockCredentialCache: { getAll: jest.Mock; extractSignedJwt: jest.Mock };
  let mockCredentialDisplay: { resolveMetadata: jest.Mock; buildRequestedFields: jest.Mock };
  const toPending = (resp: any, overrides: Partial<PendingPresentationRequest> = {}): PendingPresentationRequest => ({
    responseUri: resp.redirectUri,
    state: resp.state,
    nonce: resp.nonce,
    clientId: resp.clientId,
    dcqlQuery: resp.dcqlQuery,
    clientMetadata: resp.clientMetadata,
    credentialIds: (resp.selectableVcList ?? []).map((c: VerifiableCredential) => c.id),
    verifierTrusted: true,
    ...overrides,
  });
  const freshParams = (resp: any = mockExecutionResponse, overrides: Partial<PendingPresentationRequest> = {}) =>
    ({ requestId: store.put(toPending(resp, overrides)) });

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
    store = new PresentationRequestStore();
    mockCredentialCache = {
      getAll: jest.fn().mockReturnValue(mockExecutionResponse.selectableVcList),
      extractSignedJwt: jest.fn((c: VerifiableCredential) => c.credentialEncoded),
    };
    mockCredentialDisplay = {
      resolveMetadata: jest.fn().mockResolvedValue(null),
      buildRequestedFields: jest.fn().mockReturnValue([{ label: 'Nombre', value: 'Laura' }]),
    };
    mockActivatedRoute = {
      queryParams: defer(() => of(freshParams()))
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
        { provide: PresentationRequestStore, useFactory: () => store },
        { provide: CredentialCacheService, useValue: mockCredentialCache },
        { provide: CredentialDisplayService, useValue: mockCredentialDisplay },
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

      expect(getExecutionParamsSpy).toHaveBeenCalledWith({ requestId: expect.any(String) });
      expect(formatCredListSpy).toHaveBeenCalled();
      expect(resetIsClickListSpy).toHaveBeenCalled();
    });
  });

  describe('getExecutionParamsFromQueryParams & Consent Data', () => {
    it('should parse execution response and set VCReply properties', () => {
      component.getExecutionParamsFromQueryParams(freshParams());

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
      component.getExecutionParamsFromQueryParams(freshParams());

      expect(component._VCReply.clientName).toBe('Cliente Test');
    });

    it('should leave VCReply.clientName empty and show the domain when the verifier sends no client_name', () => {
      const { clientMetadata, ...withoutMetadata } = mockExecutionResponse;

      component.getExecutionParamsFromQueryParams(freshParams(withoutMetadata));

      expect(component._VCReply.clientName).toBe('');
      expect(component.clientName).toBe('client.example.com');
    });
  });

  describe('presentation request from memory, not from the URL', () => {
    it('rejects a crafted link carrying the request in executionResponse', () => {
      mockRouter.navigate.mockClear();
      const loaded = component.getExecutionParamsFromQueryParams({ executionResponse: JSON.stringify(mockExecutionResponse) });

      expect(loaded).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
      expect(mockToast.showErrorAlertByTranslateLabel).toHaveBeenCalledWith('errors.invalid-presentation-request');
    });

    it('accepts each request id only once', () => {
      const params = freshParams();
      expect(component.getExecutionParamsFromQueryParams(params)).toBe(true);
      expect(component.getExecutionParamsFromQueryParams(params)).toBe(false);
    });

    it('only offers credentials that exist in the wallet store', () => {
      const forged = { ...mockExecutionResponse.selectableVcList[0], id: 'forged-vc' };
      component.getExecutionParamsFromQueryParams(
        freshParams({ ...mockExecutionResponse, selectableVcList: [forged] })
      );

      expect(component.executionResponse.selectableVcList).toEqual([]);
    });

    it('does not mutate the credentials held in the store', () => {
      const original = JSON.stringify(mockExecutionResponse.selectableVcList);
      component.getExecutionParamsFromQueryParams(freshParams());
      component.formatCredList();

      expect(JSON.stringify(mockExecutionResponse.selectableVcList)).toBe(original);
    });

    it('shows the host the presentation will be sent to', () => {
      component.getExecutionParamsFromQueryParams(freshParams());

      expect(component.responseDomain).toBe('example.com');
    });

    it('names an x509_san_dns verifier by its DNS name when it sends no client_name', () => {
      const { clientMetadata, ...withoutMetadata } = mockExecutionResponse;
      component.getExecutionParamsFromQueryParams(
        freshParams({ ...withoutMetadata, clientId: 'x509_san_dns:verifier.example.org' })
      );

      expect(component.clientName).toBe('verifier.example.org');
    });

    it('flags a verifier outside the trust list', () => {
      component.getExecutionParamsFromQueryParams(freshParams(mockExecutionResponse, { verifierTrusted: false }));

      expect(component.verifierTrusted).toBe(false);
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

    it('should present exactly the confirmed credential', async () => {
      await component.sendCred(mockCred);

      expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs)
        .toHaveBeenCalledWith(expect.objectContaining({ selectedVcList: [mockCred] }));
      expect(component.sending()).toBe(false);
    });

    it('should ignore a second tap while a presentation is in progress', async () => {
      let finish!: () => void;
      mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs
        .mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
      const otherCred = { ...mockCred, id: 'vc2' } as VerifiableCredential;

      const first = component.sendCred(mockCred);
      await component.sendCred(otherCred);
      expect(component.sending()).toBe(true);
      await new Promise((r) => setTimeout(r));
      finish();
      await first;

      expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
      expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mock.calls[0][0].selectedVcList).toEqual([mockCred]);
    });

    it('should not open a second confirmation on a double tap of "Send"', async () => {
      component.credList = [mockCred];
      component.resetIsClickList();

      component.sendSelected();
      component.sendSelected();
      await new Promise((r) => setTimeout(r));

      // One confirmation and one result alert: the second tap did nothing.
      expect(mockAlertController.create).toHaveBeenCalledTimes(2);
      expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
    });

    it('should allow sending again after the holder cancels the confirmation', async () => {
      mockAlert.onDidDismiss.mockResolvedValueOnce({ role: 'cancel' });

      await component.sendCred(mockCred);
      expect(component.sending()).toBe(false);
      await component.sendCred(mockCred);

      expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
    });

    it('should not keep the chosen credential on the shared reply', async () => {
      await component.sendCred(mockCred);

      expect(component._VCReply.selectedVcList).toEqual([]);
    });

    it('should navigate back to /tabs/credentials when building the presentation fails', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockRejectedValueOnce(new Error('boom'));

      await component.sendCred(mockCred);

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
      expect(component.sending()).toBe(false);
    });

    it('should name the recipient in the confirmation dialog', async () => {
      component.clientName = 'Hospital Demo';
      component.responseDomain = 'verifier.example';

      await component.sendCred(mockCred);

      expect(mockTranslateService.instant).toHaveBeenCalledWith('vc-selector.send-confirm-message', { verifier: 'Hospital Demo', domain: 'verifier.example' });
      expect(mockAlertController.create.mock.calls[0][0]).toHaveProperty('message');
    });

    it('should not send anything when a card is only selected', () => {
      const sendSpy = jest.spyOn(component, 'sendCred');
      component.credList = [mockCred, { ...mockCred, id: 'vc2' }];
      component.resetIsClickList();

      component.selectCard(1);

      expect(component.selectedIndex).toBe(1);
      expect(sendSpy).not.toHaveBeenCalled();
    });

    it('should preselect the only candidate and send it from the footer button', () => {
      const sendSpy = jest.spyOn(component, 'sendCred').mockResolvedValue(undefined);
      component.credList = [mockCred];
      component.resetIsClickList();

      component.sendSelected();

      expect(component.selectedIndex).toBe(0);
      expect(sendSpy).toHaveBeenCalledWith(mockCred);
    });

    it('should list only the claims the verifier asked for when an SD-JWT card is selected', async () => {
      const sdJwtCred = { ...mockCred, id: 'sd1', type: ['VerifiableCredential', 'urn:es.cgcom:doctorid:1'], credentialEncoded: 'jwt~d1~' } as unknown as VerifiableCredential;
      component._VCReply.dcqlQuery = {
        credentials: [{ id: 'carne', format: 'dc+sd-jwt', meta: { vct_values: ['urn:es.cgcom:doctorid:1'] }, claims: [{ path: ['firstName'] }] }],
      };
      component.credList = [sdJwtCred];
      component.resetIsClickList();
      await new Promise((r) => setTimeout(r));

      expect(mockCredentialDisplay.buildRequestedFields).toHaveBeenCalledWith(sdJwtCred.credentialSubject, null, [['firstName']]);
      expect(component.sharedFields).toEqual([{ label: 'Nombre', value: 'Laura' }]);
      expect(component.sharesWholeCredential).toBe(false);
    });

    it('should warn that the whole credential is shared when it cannot be disclosed selectively', async () => {
      component.credList = [{ ...mockCred, credentialEncoded: 'header.payload.sig' } as VerifiableCredential];
      component.resetIsClickList();
      await new Promise((r) => setTimeout(r));

      expect(component.sharesWholeCredential).toBe(true);
      expect(component.sharedFields).toEqual([]);
    });

    it('should not send when nothing is selected', () => {
      const sendSpy = jest.spyOn(component, 'sendCred');
      component.credList = [mockCred, { ...mockCred, id: 'vc2' }];
      component.resetIsClickList();

      component.sendSelected();

      expect(sendSpy).not.toHaveBeenCalled();
    });

    it('should tell the holder the credential was sent once the presentation succeeds', async () => {
      await component.sendCred(mockCred);
      await Promise.resolve();

      // 1st alert: confirmation; 2nd alert: result
      expect(mockAlertController.create).toHaveBeenCalledTimes(2);
      expect(mockAlert.present).toHaveBeenCalledTimes(2);
    });

    it('should tell the holder the credential was NOT sent when the presentation fails', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockRejectedValueOnce(new Error('boom'));

      await component.sendCred(mockCred);
      await Promise.resolve();

      expect(mockAlertController.create).toHaveBeenCalledTimes(2);
      expect(mockAlertController.create.mock.calls[1][0]).toEqual(expect.objectContaining({ buttons: [expect.objectContaining({ role: 'cancel' })] }));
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

      // The only candidate is preselected
      expect(component.selectedIndex).toBe(0);
    });
  });
});
