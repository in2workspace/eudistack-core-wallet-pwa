import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, ActivatedRoute } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { EventEmitter } from '@angular/core';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { VcSelectorPage } from './vc-selector.page';
import { VerifiableCredential, CredentialStatus, Issuer, CredentialSubject, Mandate, Mandatee, Mandator, Power, LifeCycleStatus } from 'src/app/core/models/verifiable-credential';
import { Oid4vpEngineService } from 'src/app/core/protocol/oid4vp/oid4vp.engine.service';
import { VerifierRedirect } from 'src/app/core/protocol/oid4vp/verifier-redirect.util';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { TabBarVisibilityService } from 'src/app/core/services/tab-bar-visibility.service';
import { BrowserNavigationService } from 'src/app/core/services/browser-navigation.service';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import { SingleInstanceService } from 'src/app/core/services/single-instance.service';
import { UserPreferencesService} from "../../shared/services/user-preferences.service";

const TEXTS: Record<string, string> = {
  'vc-selector.request-title-one': '{{verifier}} te pide tu {{credential}}',
  'vc-selector.request-title-many': '{{verifier}} te pide una acreditación',
  'vc-selector.request-title-fallback': 'Una plataforma',
  'vc-selector.choose-title': '¿Qué acreditación compartes con {{verifier}}?',
  'vc-selector.issued-on': 'del {{date}}',
  'vc-selector.share-title': '¿Compartir tu {{credential}}?',
  'vc-selector.share-message': 'Vas a compartir tu {{credential}} con {{verifier}}.',
  'vc-selector.share-message-passkey': 'Vas a compartir tu {{credential}} con {{verifier}}. Te pediremos {{unlock}} para firmarlo.',
  'vc-selector.choose-message-passkey': 'Te pediremos {{unlock}} para firmarlo.',
  'passkey-unlock.other': 'tu huella, tu cara o tu PIN',
  'vc-selector.share-button': 'Compartir con {{verifier}}',
  'vc-selector.share-button-fallback': 'Compartir',
  'vc-selector.cancel': 'Cancelar',
  'vc-selector.verifier-fallback': 'esta plataforma',
  'vc-selector.credential-fallback': 'acreditación',
  'vc-selector.presentation-request': 'Solicitud de acreditación',
  'vc-selector.no-valid-credential': 'No tienes ninguna acreditación válida para esta petición.',
};
const translateText = (key: string, params?: Record<string, string>): string =>
  (TEXTS[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_m, name: string) => params?.[name] ?? '');

describe('VcSelectorPage', () => {
  let component: VcSelectorPage;
  let fixture: ComponentFixture<VcSelectorPage>;
  let mockRouter: jest.Mocked<Router>;
  let mockActivatedRoute: any;
  let mockTranslateService: jest.Mocked<TranslateService>;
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

  const mockQueryParams = {
    executionResponse: JSON.stringify(mockExecutionResponse)
  };

    let mockOid4vpEngineService: jest.Mocked<Oid4vpEngineService>;
  let mockLoader: jest.Mocked<LoaderService>;
  let mockToast: jest.Mocked<ToastServiceHandler>;
  let mockBrowserNavigation: { follow: jest.Mock };
  let mockDisplayService: { getDisplayName: jest.Mock };
  let mockAlertController: { create: jest.Mock };
  /** The role and data the next confirmation alert is dismissed with. */
  let alertRole: string;
  let mockSingleInstance: { holdLeadership: jest.Mock; releaseLeadership: jest.Mock };
  let alertData: unknown;

  beforeEach(async () => {
    // Create mocks with Jest
    mockRouter = {
      navigate: jest.fn()
    } as any;

    mockTranslateService = {
      instant: jest.fn(translateText),
      // Only exercised by the translate="no" shielding test below, which calls
      // fixture.detectChanges() and therefore triggers the `| translate` pipe on
      // sibling nodes (header-subtitle) — every other test in this spec never
      // renders the template, so TranslatePipe's dependencies were never needed
      // before (same mock shape as activity-detail.component.spec.ts).
      get: jest.fn((key: string, params?: Record<string, string>) => of(translateText(key, params))),
      onLangChange: new EventEmitter<LangChangeEvent>(),
      onTranslationChange: new EventEmitter(),
      onDefaultLangChange: new EventEmitter(),
      currentLang: 'es'
    } as any;

    // Mock ActivatedRoute
    mockActivatedRoute = {
      queryParams: of(mockQueryParams)
    };

      mockOid4vpEngineService = {
      buildVerifiablePresentationWithSelectedVCs: jest.fn().mockResolvedValue({ redirectUri: null }),
      declineAuthorizationRequest: jest.fn().mockResolvedValue({ kind: 'none' }),
    } as any;

    mockLoader = {
      addLoadingProcess: jest.fn(),
      removeLoadingProcess: jest.fn(),
    } as any;

    mockToast = {
      showErrorAlertByTranslateLabel: jest.fn().mockReturnValue(of(undefined)),
    } as any;

    mockBrowserNavigation = { follow: jest.fn() };
    mockSingleInstance = { holdLeadership: jest.fn(), releaseLeadership: jest.fn() };
    mockDisplayService = { getDisplayName: jest.fn().mockResolvedValue('DoctorID') };
    alertRole = 'cancel';
    alertData = undefined;
    mockAlertController = {
      create: jest.fn().mockImplementation(async () => ({
        present: jest.fn().mockResolvedValue(undefined),
        onDidDismiss: jest.fn().mockImplementation(async () => ({ role: alertRole, data: alertData })),
      })),
    };

    mockUserPrefs = {
      darkMode: jest.fn().mockReturnValue(false)
    };

    await TestBed.configureTestingModule({
      imports: [VcSelectorPage],
      providers: [
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
        { provide: TranslateService, useValue: mockTranslateService },
        { provide: Oid4vpEngineService, useValue: mockOid4vpEngineService },
        { provide: BrowserNavigationService, useValue: mockBrowserNavigation },
        { provide: SingleInstanceService, useValue: mockSingleInstance },
        { provide: CredentialDisplayService, useValue: mockDisplayService },
        { provide: LoaderService, useValue: mockLoader },
        { provide: ToastServiceHandler, useValue: mockToast },
        { provide: AlertController, useValue: mockAlertController }
      ]
    })
      .compileComponents();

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
      const loadLabelsSpy = jest.spyOn(VcSelectorPage.prototype as any, 'loadLabels');

      // Ara creem el component (després dels espies)
      fixture = TestBed.createComponent(VcSelectorPage);
      component = fixture.componentInstance;

      expect(getExecutionParamsSpy).toHaveBeenCalledWith(mockQueryParams);
      expect(formatCredListSpy).toHaveBeenCalled();
      expect(loadLabelsSpy).toHaveBeenCalled();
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

  describe('the screen is a request', () => {
    const validCred = (id: string): VerifiableCredential => ({
      '@context': ['https://www.w3.org/2018/credentials/v1'],
      id,
      type: ['VerifiableCredential', 'learcredential.employee.w3c.4'],
      issuer: mockIssuer,
      validFrom: '2024-01-01T00:00:00Z',
      validUntil: '2030-01-01T00:00:00Z',
      credentialSubject: mockCredentialSubject,
      lifeCycleStatus: 'VALID',
    } as VerifiableCredential);

    let tabBar: TabBarVisibilityService;

    /** Lets the name lookups and the share promise finish, then renders. */
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
      fixture.detectChanges();
    };

    /** Opens the page with `valid` valid credentials and the given client metadata. */
    const open = async (valid: number, clientMetadata: any = mockExecutionResponse.clientMetadata) => {
      await settle();
      fixture.destroy();
      mockActivatedRoute.queryParams = of({
        executionResponse: JSON.stringify({
          ...mockExecutionResponse,
          selectableVcList: Array.from({ length: valid }, (_v, i) => validCred(`vc${i + 1}`)),
          clientMetadata,
        }),
      });
      mockAlertController.create.mockClear();
      mockRouter.navigate.mockClear();
      fixture = TestBed.createComponent(VcSelectorPage);
      component = fixture.componentInstance;
      await settle();
    };
    const el = (): HTMLElement => fixture.nativeElement;
    const click = async (selector: string, index = 0) => {
      (el().querySelectorAll(selector)[index] as HTMLElement).click();
      await settle();
    };
    const title = () => el().querySelector('h1') as HTMLElement;

    beforeEach(() => {
      tabBar = TestBed.inject(TabBarVisibilityService);
    });

    describe('tab bar', () => {
      it('is hidden while the request is shown', async () => {
        await open(1);
        expect(tabBar.hidden()).toBe(true);
      });

      it('comes back when the page is left (cancel, browser back or any navigation)', async () => {
        await open(1);
        component.ionViewWillLeave();
        expect(tabBar.hidden()).toBe(false);
        component.ionViewWillEnter();
        expect(tabBar.hidden()).toBe(true);
        fixture.destroy();
        expect(tabBar.hidden()).toBe(false);
      });

      it('comes back when the success screen is shown', async () => {
        alertRole = 'confirm';
        await open(1);
        expect(component.done()).toBe(true);
        expect(tabBar.hidden()).toBe(false);
      });
    });

    describe('tab leadership', () => {
      const lastCallOf = (mock: jest.Mock) => Math.max(0, ...mock.mock.invocationCallOrder);
      const lastHold = () =>
        lastCallOf(mockSingleInstance.holdLeadership) > lastCallOf(mockSingleInstance.releaseLeadership)
          ? 'held'
          : 'released';

      it('holds it while the consent is open, so an offer or onboarding link in another tab does not take it', async () => {
        mockAlertController.create.mockImplementation(async () => ({
          present: jest.fn().mockResolvedValue(undefined),
          onDidDismiss: jest.fn().mockReturnValue(new Promise(() => undefined)),
          dismiss: jest.fn().mockResolvedValue(true),
        }));

        await open(1);

        expect(mockSingleInstance.holdLeadership).toHaveBeenCalledWith('presentation');
        expect(lastHold()).toBe('held');
      });

      it('lets it go when the page is left and holds it again when it comes back to the request', async () => {
        await open(1);

        component.ionViewWillLeave();
        expect(lastHold()).toBe('released');
        component.ionViewWillEnter();
        expect(lastHold()).toBe('held');
      });

      it('lets it go when the success screen is shown', async () => {
        alertRole = 'confirm';

        await open(1);

        expect(component.done()).toBe(true);
        expect(lastHold()).toBe('released');
      });

      it('lets it go when the page is destroyed', async () => {
        await open(1);

        fixture.destroy();

        expect(lastHold()).toBe('released');
      });
    });

    const alertOptions = (call = 0) => mockAlertController.create.mock.calls[call][0];

    describe('one valid credential', () => {
      it('opens the confirmation alert at once, with nothing to choose', async () => {
        await open(1);

        expect(mockAlertController.create).toHaveBeenCalledTimes(1);
        expect(alertOptions()).toEqual(expect.objectContaining({
          header: '¿Compartir tu DoctorID?',
          message: 'Vas a compartir tu DoctorID con Cliente Test.',
          backdropDismiss: false,
        }));
        expect(alertOptions().buttons.map((b: any) => [b.text, b.role])).toEqual([
          ['Cancelar', 'cancel'],
          ['Compartir con Cliente Test', 'confirm'],
        ]);
      });

      it('shows only the request behind the alert: no card and no options', async () => {
        await open(1);

        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('Cliente Test te pide tu DoctorID');
        expect(el().querySelector('app-vc-view')).toBeNull();
        expect(alertOptions().inputs).toBeUndefined();
      });

      it('shields the verifier and credential names from the browser translation', async () => {
        await open(1);
        const shielded = Array.from(title().querySelectorAll('[translate="no"]')).map((n) => n.textContent?.trim());
        expect(shielded).toEqual(['Cliente Test', 'DoctorID']);
      });

      it('splits the title in plain and shielded parts, keeping marker-like text in a name literal', async () => {
        await open(1);
        component.clientName = '{{C}} \uE000C\uE000';

        expect(component.titleParts).toEqual([
          { text: '{{C}} \uE000C\uE000', shield: true },
          { text: ' te pide tu ', shield: false },
          { text: 'DoctorID', shield: true },
        ]);
      });

      it('shares the credential when the alert is confirmed', async () => {
        alertRole = 'confirm';
        await open(1);

        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
        expect(component._VCReply.selectedVcList.map((c) => c.id)).toEqual(['vc1']);
        expect(component.done()).toBe(true);
      });

      describe('when signing asks for the passkey', () => {
        beforeEach(() => {
          (mockOid4vpEngineService as { asksForPasskey: boolean }).asksForPasskey = true;
        });

        it('says in the confirmation that the passkey will be asked to sign', async () => {
          await open(1);

          expect(alertOptions().message)
            .toBe('Vas a compartir tu DoctorID con Cliente Test. Te pediremos tu huella, tu cara o tu PIN para firmarlo.');
        });

        it('says it too when there are several to choose from', async () => {
          await open(2);

          expect(alertOptions().message).toBe('Te pediremos tu huella, tu cara o tu PIN para firmarlo.');
        });
      });

      it('follows the Verifier redirect_uri with a full page navigation', async () => {
        alertRole = 'confirm';
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockResolvedValueOnce({ redirectUri: 'https://verifier.example.com/ok' });

        await open(1);

        expect(mockBrowserNavigation.follow).toHaveBeenCalledWith('https://verifier.example.com/ok');
        expect(component.done()).toBe(false);
        expect(mockRouter.navigate).not.toHaveBeenCalled();
      });

      it('closes the alert when the page is left, and does not navigate', async () => {
        let resolveDismiss!: (value: { role: string }) => void;
        const dismiss = jest.fn((_data: unknown, role: string) => { resolveDismiss({ role }); return Promise.resolve(true); });
        mockAlertController.create.mockImplementationOnce(async () => ({
          present: jest.fn().mockResolvedValue(undefined),
          onDidDismiss: () => new Promise((resolve) => { resolveDismiss = resolve; }),
          dismiss,
        }));
        await open(1);
        mockRouter.navigate.mockClear();

        fixture.destroy();
        await new Promise((resolve) => setTimeout(resolve));

        expect(dismiss).toHaveBeenCalledWith(undefined, 'page-left');
        expect(mockRouter.navigate).not.toHaveBeenCalled();
        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).not.toHaveBeenCalled();
      });

      it('leaves the request without sending when the alert is cancelled', async () => {
        await open(1);

        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).not.toHaveBeenCalled();
      });

      it('tells the Verifier the holder denied the request when the alert is cancelled', async () => {
        await open(1);

        expect(mockOid4vpEngineService.declineAuthorizationRequest)
          .toHaveBeenCalledWith('http://example.com/callback', 'test-state');
      });

      it('follows the Verifier redirect_uri after a cancel instead of going to the credentials', async () => {
        mockOid4vpEngineService.declineAuthorizationRequest
          .mockResolvedValueOnce({ kind: 'follow', url: 'https://verifier.example.com/denied' });

        await open(1);

        expect(mockBrowserNavigation.follow).toHaveBeenCalledWith('https://verifier.example.com/denied');
        expect(mockRouter.navigate).not.toHaveBeenCalled();
      });

      it('warns and goes to the credentials when the Verifier redirect_uri of a cancel cannot be followed', async () => {
        mockOid4vpEngineService.declineAuthorizationRequest.mockResolvedValueOnce({ kind: 'refused' });

        await open(1);

        expect(mockToast.showErrorAlertByTranslateLabel).toHaveBeenCalledWith('errors.verifier-decline-redirect-refused');
        expect(mockBrowserNavigation.follow).not.toHaveBeenCalled();
        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
      });

      it('goes to the credentials without a warning when a cancel has no Verifier redirect_uri', async () => {
        await open(1);

        expect(mockToast.showErrorAlertByTranslateLabel).not.toHaveBeenCalled();
        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
      });

      it('does not navigate after a cancel when the page was left while the Verifier answered', async () => {
        let release: (value: VerifierRedirect) => void = () => undefined;
        mockOid4vpEngineService.declineAuthorizationRequest.mockReturnValueOnce(
          new Promise((resolve) => { release = resolve; })
        );
        await open(1);

        fixture.destroy();
        release({ kind: 'follow', url: 'https://verifier.example.com/denied' });
        await new Promise((resolve) => setTimeout(resolve));

        expect(mockBrowserNavigation.follow).not.toHaveBeenCalled();
        expect(mockRouter.navigate).not.toHaveBeenCalled();
      });

      it('goes to the credentials and allows sharing again when building the presentation fails', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        alertRole = 'confirm';
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockRejectedValueOnce(new Error('boom'));

        await open(1);

        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
        expect(component.sharing()).toBe(false);
        expect(component.selectedIndex()).toBeNull();
        expect(mockLoader.removeLoadingProcess).toHaveBeenCalled();
      });

      it('goes to the credentials from the success screen', async () => {
        await open(1);
        mockRouter.navigate.mockClear();
        component.goToCredentials();

        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
      });
    });

    describe('sending', () => {
      it('sends once when it is asked twice', async () => {
        await open(2);
        component.selectedIndex.set(0);
        let release!: () => void;
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockReturnValueOnce(
          new Promise((resolve) => { release = () => resolve({ redirectUri: null }); }),
        );

        const first = component.share();
        const second = component.share();
        release();
        await Promise.all([first, second]);

        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
      });

      it('does not allow a second send after a redirect', async () => {
        await open(2);
        component.selectedIndex.set(0);
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockResolvedValue({ redirectUri: 'https://verifier.example.com/ok' });

        await component.share();
        await component.share();

        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
      });
    });

    describe('several valid credentials', () => {
      it('asks in one alert which one to share, with a radio option each that tells them apart', async () => {
        await open(2);

        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('Cliente Test te pide una acreditación');
        expect(mockAlertController.create).toHaveBeenCalledTimes(1);
        expect(alertOptions().header).toBe('¿Qué acreditación compartes con Cliente Test?');
        expect(alertOptions().message).toBeUndefined();
        expect(alertOptions().inputs).toEqual([
          { type: 'radio', label: 'DoctorID · John Doe · del 01/01/2024', value: 0, checked: true },
          { type: 'radio', label: 'DoctorID · John Doe · del 01/01/2024', value: 1, checked: false },
        ]);
        expect(alertOptions().buttons.map((b: any) => [b.text, b.role])).toEqual([
          ['Cancelar', 'cancel'],
          ['Compartir con Cliente Test', 'confirm'],
        ]);
      });

      it('shares the checked credential only', async () => {
        alertRole = 'confirm';
        alertData = { values: 1 };
        // The list is shown in reverse order: option 1 is vc1.
        await open(2);

        expect(component._VCReply.selectedVcList.map((c) => c.id)).toEqual(['vc1']);
      });

      it('leaves the request without sending when the alert is cancelled', async () => {
        await open(2);

        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).not.toHaveBeenCalled();
      });

      it('falls back to the first option when the alert returns no valid value', async () => {
        alertRole = 'confirm';
        alertData = { values: 'x' };
        await open(2);

        expect(component._VCReply.selectedVcList.map((c) => c.id)).toEqual(['vc2']);
      });
    });

    describe('a new request in the same page (the page stays cached)', () => {
      let requests: Subject<Record<string, string>>;
      const request = (state: string) => ({
        executionResponse: JSON.stringify({
          ...mockExecutionResponse,
          state,
          selectableVcList: [validCred('vc1')],
        }),
      });
      const start = async () => {
        await settle();
        fixture.destroy();
        requests = new Subject();
        mockActivatedRoute.queryParams = requests.asObservable();
        mockAlertController.create.mockClear();
        mockRouter.navigate.mockClear();
        mockBrowserNavigation.follow.mockClear();
        mockOid4vpEngineService.declineAuthorizationRequest.mockClear();
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockClear();
        fixture = TestBed.createComponent(VcSelectorPage);
        component = fixture.componentInstance;
      };

      it('asks again after a cross-device presentation', async () => {
        await start();
        alertRole = 'confirm';
        requests.next(request('state-1'));
        await settle();
        expect(component.done()).toBe(true);

        requests.next(request('state-2'));
        await settle();

        expect(mockAlertController.create).toHaveBeenCalledTimes(2);
        expect(component._VCReply.state).toBe('state-2');
        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(2);
        expect(component.done()).toBe(true);
      });

      it('shows the request, not the final screen, while the new consent is open', async () => {
        await start();
        alertRole = 'confirm';
        requests.next(request('state-1'));
        await settle();
        mockAlertController.create.mockImplementationOnce(async () => ({
          present: jest.fn().mockResolvedValue(undefined),
          onDidDismiss: () => new Promise(() => undefined),
          dismiss: jest.fn(),
        }));

        requests.next(request('state-2'));
        await settle();

        expect(component.done()).toBe(false);
        expect(component.sharing()).toBe(false);
        expect(tabBar.hidden()).toBe(true);
      });

      it('closes the open consent without cancelling the new request', async () => {
        await start();
        let dismissOpen: (value: { role: string }) => void = () => undefined;
        const openAlert = {
          present: jest.fn().mockResolvedValue(undefined),
          onDidDismiss: () => new Promise((resolve) => { dismissOpen = resolve; }),
          dismiss: jest.fn().mockImplementation(async (_data: unknown, role: string) => { dismissOpen({ role }); return true; }),
        };
        mockAlertController.create.mockImplementationOnce(async () => openAlert);
        requests.next(request('state-1'));
        await settle();

        alertRole = 'confirm';
        requests.next(request('state-2'));
        await settle();

        expect(openAlert.dismiss).toHaveBeenCalledWith(undefined, 'replaced');
        expect(mockOid4vpEngineService.declineAuthorizationRequest).not.toHaveBeenCalled();
        expect(mockRouter.navigate).not.toHaveBeenCalled();
        expect(mockAlertController.create).toHaveBeenCalledTimes(2);
        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs)
          .toHaveBeenCalledWith(expect.objectContaining({ state: 'state-2' }));
      });

      it('ignores the answer of the previous presentation', async () => {
        await start();
        let finishFirst: (value: { redirectUri: string | null }) => void = () => undefined;
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockReturnValueOnce(
          new Promise((resolve) => { finishFirst = resolve; })
        );
        alertRole = 'confirm';
        requests.next(request('state-1'));
        await settle();

        alertRole = 'cancel';
        requests.next(request('state-2'));
        await settle();
        finishFirst({ redirectUri: 'https://verifier.example.com/old' });
        await settle();

        expect(mockBrowserNavigation.follow).not.toHaveBeenCalled();
        expect(component.done()).toBe(false);
      });
    });

    describe('no valid credential (as before)', () => {
      beforeEach(() => open(0));

      it('shows the verifier name and the request subtitle, with no card and only Cancel', () => {
        expect(title().textContent?.trim()).toBe('Cliente Test');
        expect(el().textContent).toContain('No tienes ninguna acreditación válida para esta petición.');
        expect(el().querySelectorAll('app-vc-view')).toHaveLength(0);
        expect(el().querySelector('.share-button')).toBeNull();
        expect(el().querySelector('.cancel-button')).toBeTruthy();
      });

      it('keeps the tab bar hidden and shields the verifier name', () => {
        expect(title().getAttribute('translate')).toBe('no');
        expect(tabBar.hidden()).toBe(true);
      });

      it('tells the Verifier the holder denied the request when Cancel is tapped', async () => {
        mockOid4vpEngineService.declineAuthorizationRequest.mockClear();
        mockRouter.navigate.mockClear();
        await click('.cancel-button');

        expect(mockOid4vpEngineService.declineAuthorizationRequest)
          .toHaveBeenCalledWith('http://example.com/callback', 'test-state');
        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
      });

      it('sends the denial once when Cancel is tapped twice', async () => {
        mockOid4vpEngineService.declineAuthorizationRequest.mockClear();
        mockOid4vpEngineService.declineAuthorizationRequest.mockReturnValueOnce(new Promise(() => undefined));

        await click('.cancel-button');
        await click('.cancel-button');

        expect(mockOid4vpEngineService.declineAuthorizationRequest).toHaveBeenCalledTimes(1);
      });
    });

    describe('fallbacks', () => {
      it('uses the domain in the title and the generic words when there is no client_name', async () => {
        await open(1, {});

        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('client.example.com te pide tu DoctorID');
        expect(alertOptions().message).toBe('Vas a compartir tu DoctorID con esta plataforma.');
        expect(alertOptions().buttons[1].text).toBe('Compartir');
      });

      it('uses "acreditación" when the credential has no display name', async () => {
        mockDisplayService.getDisplayName.mockImplementationOnce(() => { throw new Error('no metadata'); });
        await open(1);

        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('Cliente Test te pide tu acreditación');
      });

      it('keeps the logo and the official site, policy and terms links', async () => {
        await open(1, { ...mockExecutionResponse.clientMetadata, client_uri: 'https://c.example', policy_uri: 'https://p.example', tos_uri: 'https://t.example' });

        expect(el().querySelector('img.header-logo')).toBeTruthy();
        expect(Array.from(el().querySelectorAll('.legal-link')).map((a) => a.getAttribute('href'))).toEqual(['https://c.example', 'https://p.example', 'https://t.example']);
      });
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
});
