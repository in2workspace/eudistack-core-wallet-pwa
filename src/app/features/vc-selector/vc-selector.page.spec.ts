import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, ActivatedRoute } from '@angular/router';
import { Component, EventEmitter, Input } from '@angular/core';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { VcSelectorPage } from './vc-selector.page';
import { VerifiableCredential, CredentialStatus, Issuer, CredentialSubject, Mandate, Mandatee, Mandator, Power, LifeCycleStatus } from 'src/app/core/models/verifiable-credential';
import { Oid4vpEngineService } from 'src/app/core/protocol/oid4vp/oid4vp.engine.service';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { TabBarVisibilityService } from 'src/app/core/services/tab-bar-visibility.service';
import { VcViewComponent } from '../../shared/components/vc-view/vc-view.component';
import { BrowserNavigationService } from 'src/app/core/services/browser-navigation.service';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import { UserPreferencesService} from "../../shared/services/user-preferences.service";

@Component({ selector: 'app-vc-view', template: '<div class="stub-card">{{ credentialInput$.id }}</div>' })
class StubVcViewComponent {
  @Input('credentialInput$') public credentialInput$!: VerifiableCredential;
  @Input('enableDetailView$') public enableDetailView$ = true;
}

const TEXTS: Record<string, string> = {
  'vc-selector.request-title-one': '{{verifier}} te pide tu {{credential}}',
  'vc-selector.request-title-many': '{{verifier}} te pide una acreditación',
  'vc-selector.request-title-fallback': 'Una plataforma',
  'vc-selector.choose-instruction': 'Elige cuál quieres compartir.',
  'vc-selector.choose-button': 'Elegir',
  'vc-selector.choose-button-named': 'Elegir {{credential}}',
  'vc-selector.choose-another': 'Elegir otra',
  'vc-selector.share-message': 'Vas a compartir tu {{credential}} con {{verifier}}.',
  'vc-selector.share-button': 'Compartir con {{verifier}}',
  'vc-selector.share-button-fallback': 'Compartir',
  'vc-selector.cancel': 'Cancelar',
  'vc-selector.verifier-fallback': 'esta plataforma',
  'vc-selector.credential-fallback': 'acreditación',
  'vc-selector.presentation-request': 'Solicitud de acreditación',
  'vc-selector.presentation-request-verifier': 'Elige la acreditación que quieres presentar',
  'vc-selector.select-instruction': 'Pulsa la acreditación que quieres presentar',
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
    } as any;

    mockLoader = {
      addLoadingProcess: jest.fn(),
      removeLoadingProcess: jest.fn(),
    } as any;

    mockToast = {
      showErrorAlertByTranslateLabel: jest.fn(),
    } as any;

    mockBrowserNavigation = { follow: jest.fn() };
    mockDisplayService = { getDisplayName: jest.fn().mockResolvedValue('DoctorID') };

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
        { provide: CredentialDisplayService, useValue: mockDisplayService },
        { provide: LoaderService, useValue: mockLoader },
        { provide: ToastServiceHandler, useValue: mockToast }
      ]
    })
      .overrideComponent(VcSelectorPage, { remove: { imports: [VcViewComponent] }, add: { imports: [StubVcViewComponent] } })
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
      fixture.destroy();
      mockActivatedRoute.queryParams = of({
        executionResponse: JSON.stringify({
          ...mockExecutionResponse,
          selectableVcList: Array.from({ length: valid }, (_v, i) => validCred(`vc${i + 1}`)),
          clientMetadata,
        }),
      });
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
        await open(1);
        await click('.share-button');
        expect(component.done()).toBe(true);
        expect(tabBar.hidden()).toBe(false);
      });
    });

    describe('one valid credential', () => {
      beforeEach(() => open(1));

      it('asks with the verifier and the credential, and shows the card without a choose button', () => {
        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('Cliente Test te pide tu DoctorID');
        expect(el().querySelectorAll('app-vc-view')).toHaveLength(1);
        expect((el().querySelector('app-vc-view') as any)).toBeTruthy();
        expect(el().querySelector('.choose-button')).toBeNull();
        expect(el().querySelector('.choose-another')).toBeNull();
      });

      it('shows the sentence and the primary and secondary buttons', () => {
        expect(el().querySelector('.share-message')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Vas a compartir tu DoctorID con Cliente Test.');
        expect(el().querySelector('.share-button')?.textContent?.trim()).toBe('Compartir con Cliente Test');
        expect(el().querySelector('.cancel-button')?.textContent?.trim()).toBe('Cancelar');
      });

      it('does not mark the card as an action', () => {
        const card = el().querySelector('app-vc-view') as HTMLElement;
        expect(card.getAttribute('role')).toBeNull();
        expect(card.getAttribute('tabindex')).toBeNull();
      });

      it('shields the verifier and credential names from the browser translation', () => {
        const shielded = Array.from(title().querySelectorAll('[translate="no"]')).map((n) => n.textContent?.trim());
        expect(shielded).toEqual(['Cliente Test', 'DoctorID']);
      });

      it('shares at once, with no confirmation alert', async () => {
        await click('.share-button');

        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
        expect(component._VCReply.selectedVcList.map((c) => c.id)).toEqual(['vc1']);
        expect(component.done()).toBe(true);
      });

      it('follows the Verifier redirect_uri with a full page navigation', async () => {
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockResolvedValueOnce({ redirectUri: 'https://verifier.example.com/ok' });

        await component.share();

        expect(mockBrowserNavigation.follow).toHaveBeenCalledWith('https://verifier.example.com/ok');
        expect(component.done()).toBe(false);
        expect(mockRouter.navigate).not.toHaveBeenCalled();
      });

      it('sends once when the button is pressed twice', async () => {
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
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockResolvedValue({ redirectUri: 'https://verifier.example.com/ok' });

        await component.share();
        await component.share();

        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).toHaveBeenCalledTimes(1);
      });

      it('goes to the credentials and allows pressing again when building the presentation fails', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs.mockRejectedValueOnce(new Error('boom'));

        await component.share();

        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
        expect(component.sharing()).toBe(false);
        expect(mockLoader.removeLoadingProcess).toHaveBeenCalled();
      });

      it('cancel goes to the credentials without sending', async () => {
        await click('.cancel-button');

        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).not.toHaveBeenCalled();
      });

      it('goes to the credentials from the success screen', () => {
        component.goToCredentials();

        expect(mockRouter.navigate).toHaveBeenCalledWith(['/tabs/credentials']);
      });
    });

    describe('several valid credentials', () => {
      beforeEach(() => open(2));

      it('asks for an accreditation and has a visible, named "Elegir" button on each card', () => {
        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('Cliente Test te pide una acreditación');
        expect(el().textContent).toContain('Elige cuál quieres compartir.');
        const buttons = Array.from(el().querySelectorAll('.choose-button'));
        expect(buttons).toHaveLength(2);
        expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Elegir', 'Elegir']);
        expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Elegir DoctorID', 'Elegir DoctorID']);
        expect(el().querySelector('.share-button')).toBeNull();
      });

      it('moves to the confirmation of the chosen credential, with a link to choose another', async () => {
        await click('.choose-button', 1);

        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('Cliente Test te pide tu DoctorID');
        expect(el().querySelectorAll('app-vc-view')).toHaveLength(1);
        expect(el().querySelector('.share-button')).toBeTruthy();
        expect(el().querySelector('.choose-another')?.textContent?.trim()).toBe('Elegir otra');
        expect(mockOid4vpEngineService.buildVerifiablePresentationWithSelectedVCs).not.toHaveBeenCalled();
      });

      it('shares the chosen credential only', async () => {
        // The list is shown in reverse order: the second card is vc1.
        await click('.choose-button', 1);
        await click('.share-button');

        expect(component._VCReply.selectedVcList.map((c) => c.id)).toEqual(['vc1']);
      });

      it('goes back to the choice with "Elegir otra"', async () => {
        await click('.choose-button', 0);
        await click('.choose-another');

        expect(component.view).toBe('choose');
        expect(el().querySelectorAll('.choose-button')).toHaveLength(2);
        expect(tabBar.hidden()).toBe(true);
      });

      it('moves the focus to the title when the view changes', async () => {
        await click('.choose-button', 0);
        expect(document.activeElement).toBe(title());
        await click('.choose-another');
        expect(document.activeElement).toBe(title());
      });
    });

    describe('no valid credential (as before)', () => {
      beforeEach(() => open(0));

      it('shows the verifier name and the request subtitle, with no card and only Cancel', () => {
        expect(title().textContent?.trim()).toBe('Cliente Test');
        expect(el().textContent).toContain('Elige la acreditación que quieres presentar');
        expect(el().querySelectorAll('app-vc-view')).toHaveLength(0);
        expect(el().querySelector('.share-button')).toBeNull();
        expect(el().querySelector('.cancel-button')).toBeTruthy();
      });

      it('keeps the tab bar hidden and shields the verifier name', () => {
        expect(title().getAttribute('translate')).toBe('no');
        expect(tabBar.hidden()).toBe(true);
      });
    });

    describe('fallbacks', () => {
      it('uses the domain in the title and the generic words when there is no client_name', async () => {
        await open(1, {});

        expect(title().textContent?.replace(/\s+/g, ' ').trim()).toBe('client.example.com te pide tu DoctorID');
        expect(el().querySelector('.share-message')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Vas a compartir tu DoctorID con esta plataforma.');
        expect(el().querySelector('.share-button')?.textContent?.trim()).toBe('Compartir');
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
});
