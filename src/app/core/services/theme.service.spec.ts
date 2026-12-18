import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { ThemeService } from './theme.service';
import { ColorService } from '../../shared/services/color-service.service';
import { StorageService } from '../../shared/services/storage.service';
import { Theme } from '../models/theme.model';
import { EnvironmentService } from './environment.service';
import { TenantService } from './tenant.service';
import { FALLBACK_TENANT } from '../constants/tenants.constants';
import { defaultTheme } from '../constants/default-theme.constants';

class ColorServiceMock {
  applyCustomColors = jest.fn();
}

class StorageServiceMock {
  get = jest.fn().mockResolvedValue(null);
}

const buildTheme = (overrides: Partial<Theme['branding']> = {}): Theme => ({
  tenantDomain: 'test',
  branding: {
    name: 'Test',
    primaryColor: '#001E8C',
    primaryContrastColor: '#FFFFFF',
    secondaryColor: '#003DA5',
    secondaryContrastColor: '#FFFFFF',
    logoUrl: 'assets/tenant/logo.png',
    logoDarkUrl: null,
    faviconUrl: 'assets/tenant/favicon.png',
    pwaIconUrl: 'assets/tenant/icon.png',
    ...overrides,
  },
  content: { links: [], footer: '' },
  i18n: { defaultLang: 'en', available: ['en'] },
});

describe('ThemeService', () => {
  let service: ThemeService;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, TranslateModule.forRoot()],
      providers: [
        ThemeService,
        { provide: ColorService, useClass: ColorServiceMock },
        { provide: StorageService, useClass: StorageServiceMock },
      ],
    });

    service = TestBed.inject(ThemeService);
    root = document.documentElement;
    root.removeAttribute('style');
  });

  describe('ready', () => {
    const stubLoadTheme = (impl: () => Promise<void>): void => {
      jest.spyOn(service as unknown as { loadTheme: () => Promise<void> }, 'loadTheme').mockImplementation(impl);
    };

    it('stays pending until load() has finished', async () => {
      let finishLoading!: () => void;
      stubLoadTheme(() => new Promise<void>(resolve => { finishLoading = resolve; }));
      let settled = false;
      void service.ready.then(() => { settled = true; });

      const loading = service.load();
      await Promise.resolve();
      const settledWhileLoading = settled;
      finishLoading();
      await loading;
      await service.ready;

      expect(settledWhileLoading).toBe(false);
      expect(settled).toBe(true);
    });

    it('settles even when loading the theme fails, so dependants never wait forever', async () => {
      stubLoadTheme(() => Promise.reject(new Error('theme unavailable')));

      await expect(service.load()).rejects.toThrow('theme unavailable');

      await expect(service.ready).resolves.toBeUndefined();
    });
  });

  describe('isValidCssColor', () => {
    const validate = (v: string) => (service as any).isValidCssColor(v);

    it('should accept valid 3-digit hex', () => {
      expect(validate('#FFF')).toBe(true);
      expect(validate('#abc')).toBe(true);
    });

    it('should accept valid 6-digit hex', () => {
      expect(validate('#001E8C')).toBe(true);
      expect(validate('#ffffff')).toBe(true);
    });

    it('should accept valid 8-digit hex (with alpha)', () => {
      expect(validate('#001E8CFF')).toBe(true);
    });

    it('should reject CSS url() values', () => {
      expect(validate('url(https://evil.com)')).toBe(false);
    });

    it('should reject CSS property injection', () => {
      expect(validate('#000; --other: red')).toBe(false);
    });

    it('should reject non-hex strings', () => {
      expect(validate('red')).toBe(false);
      expect(validate('rgb(0,0,0)')).toBe(false);
    });

    it('should reject empty string', () => {
      expect(validate('')).toBe(false);
    });
  });

  describe('isSafeAssetPath', () => {
    const validate = (v: string) => (service as any).isSafeAssetPath(v);

    it('should accept paths starting with assets/', () => {
      expect(validate('assets/tenant/favicon.png')).toBe(true);
    });

    it('should accept paths starting with /assets/', () => {
      expect(validate('/assets/tenant/favicon.png')).toBe(true);
    });

    it('should reject absolute URLs', () => {
      expect(validate('https://evil.com/tracker.png')).toBe(false);
    });

    it('should reject protocol-relative URLs', () => {
      expect(validate('//evil.com/tracker.png')).toBe(false);
    });

    it('should reject data URIs', () => {
      expect(validate('data:image/png;base64,abc')).toBe(false);
    });
  });

  describe('applyContextTokens', () => {
    it('should set CSS custom properties for valid hex colors', () => {
      const theme = buildTheme({
        card: { background: '#00FF00' },
      });

      (service as any).applyContextTokens(theme, root);

      expect(root.style.getPropertyValue('--card-background')).toBe('#00FF00');
    });

    it('should NOT set CSS properties when context overrides are absent', () => {
      const theme = buildTheme();

      (service as any).applyContextTokens(theme, root);

      expect(root.style.getPropertyValue('--card-background')).toBe('');
    });
  });

  describe('rewriteAssetPaths', () => {
    const rewrite = (theme: Theme, base = '/assets/tenants/acme') =>
      (service as any).rewriteAssetPaths(theme, base);

    it('expands tenant-relative paths, with or without a leading slash', () => {
      const theme = buildTheme({
        logoUrl: 'assets/tenant/logo.png',
        faviconUrl: '/assets/tenant/favicon.ico',
        pwaIconUrl: 'assets/tenant/icon.png',
      });

      rewrite(theme);

      expect(theme.branding.logoUrl).toBe('/assets/tenants/acme/logo.png');
      expect(theme.branding.faviconUrl).toBe('/assets/tenants/acme/favicon.ico');
      expect(theme.branding.pwaIconUrl).toBe('/assets/tenants/acme/icon.png');
    });

    it('leaves an already-absolute shared-bucket path untouched', () => {
      const theme = buildTheme({ logoUrl: '/assets/tenants/other/logo.png' });

      rewrite(theme);

      expect(theme.branding.logoUrl).toBe('/assets/tenants/other/logo.png');
    });

    it('maps an absent path to null and skips an absent pwa icon', () => {
      const theme = buildTheme({ logoDarkUrl: null, pwaIconUrl: undefined as any });

      rewrite(theme);

      expect(theme.branding.logoDarkUrl).toBeNull();
      expect(theme.branding.pwaIconUrl).toBeUndefined();
    });

    it('is a no-op for a theme that declares no branding', () => {
      const theme = { tenantDomain: 'test' } as unknown as Theme;

      expect(() => rewrite(theme)).not.toThrow();
    });
  });

  describe('setupI18n', () => {
    let translate: { addLangs: jest.SpyInstance; setDefaultLang: jest.SpyInstance; use: jest.SpyInstance };
    let storage: StorageServiceMock;

    beforeEach(() => {
      const real = (service as any).translate;
      translate = {
        addLangs: jest.spyOn(real, 'addLangs').mockImplementation(() => undefined),
        setDefaultLang: jest.spyOn(real, 'setDefaultLang').mockImplementation(() => undefined),
        use: jest.spyOn(real, 'use').mockImplementation(() => undefined as any),
      };
      storage = (service as any).storageService;
    });

    afterEach(() => jest.restoreAllMocks());

    it('does nothing for a theme that declares no i18n block', async () => {
      await (service as any).setupI18n({ tenantDomain: 'test' } as Theme);

      expect(translate.addLangs).not.toHaveBeenCalled();
    });

    it('honours a stored language that the tenant supports', async () => {
      storage.get.mockResolvedValue('es');
      const theme = { ...buildTheme(), i18n: { defaultLang: 'en', available: ['en', 'es'] } };

      await (service as any).setupI18n(theme);

      expect(translate.addLangs).toHaveBeenCalledWith(['en', 'es']);
      expect(translate.setDefaultLang).toHaveBeenCalledWith('en');
      expect(translate.use).toHaveBeenCalledWith('es');
    });

    it('ignores a stored language the tenant does not support and detects the browser one', async () => {
      storage.get.mockResolvedValue('de');
      Object.defineProperty(navigator, 'languages', { value: ['es-ES'], configurable: true });
      const theme = { ...buildTheme(), i18n: { defaultLang: 'en', available: ['en', 'es'] } };

      await (service as any).setupI18n(theme);

      expect(translate.use).toHaveBeenCalledWith('es');
    });

    it('falls back to the tenant default language when nothing else matches', async () => {
      storage.get.mockResolvedValue(null);
      Object.defineProperty(navigator, 'languages', { value: ['de-DE'], configurable: true });
      const theme = { ...buildTheme(), i18n: { defaultLang: 'en', available: ['en', 'es'] } };

      await (service as any).setupI18n(theme);

      expect(translate.use).toHaveBeenCalledWith('en');
    });
  });
});

describe('ThemeService environment label', () => {
  const readBlob = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });

  const setup = (label: string | null): ThemeService => {
    const environment = {
      label,
      decorate: (name: string) => (label ? `${name} (${label})` : name),
      decorateShort: (name: string) => (label ? `${name} ${label}` : name),
    };
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, TranslateModule.forRoot()],
      providers: [
        ThemeService,
        { provide: EnvironmentService, useValue: environment },
        { provide: ColorService, useClass: ColorServiceMock },
        { provide: StorageService, useClass: StorageServiceMock },
      ],
    });
    return TestBed.inject(ThemeService);
  };

  let createObjectURL: jest.Mock;
  let manifestBlob: Blob | undefined;

  beforeEach(() => {
    document.head.innerHTML = '<link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="#000">';
    document.title = '';
    manifestBlob = undefined;
    createObjectURL = jest.fn((blob: Blob) => {
      manifestBlob = blob;
      return 'blob:manifest';
    });
    (URL as any).createObjectURL = createObjectURL;
  });

  afterEach(() => {
    delete (URL as any).createObjectURL;
    document.head.innerHTML = '';
  });

  it('labels the installed name and the iOS title on DEV, leaving the tab title untouched', async () => {
    const service = setup('DEV');

    (service as any).applyTheme(buildTheme({ name: 'EUDIStack' }));

    const manifest = JSON.parse(await readBlob(manifestBlob as Blob));
    expect(manifest.name).toBe('EUDIStack Wallet (DEV)');
    expect(manifest.short_name).toBe('EUDIStack DEV');
    expect(document.querySelector<HTMLMetaElement>("meta[name='apple-mobile-web-app-title']")?.content).toBe(
      'EUDIStack DEV',
    );
    expect(document.title).toBe('EUDIStack');
  });

  it('labels the installed name on STG', async () => {
    const service = setup('STG');

    (service as any).applyTheme(buildTheme({ name: 'EUDIStack' }));

    const manifest = JSON.parse(await readBlob(manifestBlob as Blob));
    expect(manifest.name).toBe('EUDIStack Wallet (STG)');
    expect(manifest.short_name).toBe('EUDIStack STG');
  });

  it('does not label the installed name when there is no environment label', async () => {
    const service = setup(null);

    (service as any).applyTheme(buildTheme({ name: 'EUDIStack' }));

    const manifest = JSON.parse(await readBlob(manifestBlob as Blob));
    expect(manifest.name).toBe('EUDIStack Wallet');
    expect(manifest.short_name).toBe('EUDIStack');
    expect(document.querySelector<HTMLMetaElement>("meta[name='apple-mobile-web-app-title']")?.content).toBe(
      'EUDIStack',
    );
  });

  it('reuses the existing iOS title meta instead of adding a second one', () => {
    const service = setup('DEV');

    (service as any).applyTheme(buildTheme({ name: 'EUDIStack' }));
    (service as any).applyTheme(buildTheme({ name: 'Other' }));

    const metas = document.querySelectorAll("meta[name='apple-mobile-web-app-title']");
    expect(metas).toHaveLength(1);
    expect((metas[0] as HTMLMetaElement).content).toBe('Other DEV');
  });

  it('falls back to the default names when the tenant has no branding name', async () => {
    const service = setup('DEV');

    (service as any).applyTheme(buildTheme({ name: '' }));

    const manifest = JSON.parse(await readBlob(manifestBlob as Blob));
    expect(manifest.name).toBe('EUDI Wallet (DEV)');
    expect(manifest.short_name).toBe('Wallet DEV');
    expect(document.querySelector("meta[name='apple-mobile-web-app-title']")).toBeNull();
  });
});

describe('ThemeService loading fallbacks', () => {
  let service: ThemeService;
  let httpMock: HttpTestingController;
  let tenantService: { resolve: jest.Mock; tenant: jest.Mock };
  let storage: StorageServiceMock;

  const tenantTheme = buildTheme({ name: 'Tenant' });

  beforeEach(() => {
    tenantService = { resolve: jest.fn().mockResolvedValue(undefined), tenant: jest.fn().mockReturnValue('dome') };
    storage = new StorageServiceMock();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ThemeService,
        { provide: ColorService, useClass: ColorServiceMock },
        { provide: StorageService, useValue: storage },
        { provide: TenantService, useValue: tenantService },
      ],
    });
    service = TestBed.inject(ThemeService);
    httpMock = TestBed.inject(HttpTestingController);
    // JSDOM has no object URLs; the manifest is not what these tests check.
    Object.defineProperty(URL, 'createObjectURL', { value: jest.fn(() => 'blob:manifest'), configurable: true, writable: true });
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.resetTestingModule();
  });

  /** Lets the pending awaits reach the next HTTP request. */
  const settle = () => new Promise(resolve => setTimeout(resolve));

  const failRequest = (url: string) =>
    httpMock.expectOne(url).flush('missing', { status: 404, statusText: 'Not Found' });

  it('uses the tenant theme when it loads', async () => {
    const loading = service.load();
    await settle();
    httpMock.expectOne('/assets/tenants/dome/theme.json').flush(tenantTheme);
    await loading;

    expect(service.snapshot?.branding.name).toBe('Tenant');
  });

  it('falls back to the fallback tenant theme when the tenant one is missing', async () => {
    const loading = service.load();
    await settle();
    failRequest('/assets/tenants/dome/theme.json');
    await settle();
    httpMock.expectOne(`/assets/tenants/${FALLBACK_TENANT}/theme.json`).flush(buildTheme({ name: 'Fallback' }));
    await loading;

    expect(service.snapshot?.branding.name).toBe('Fallback');
  });

  it('starts with the built-in theme when both theme files are missing, instead of rejecting', async () => {
    const loading = service.load();
    await settle();
    failRequest('/assets/tenants/dome/theme.json');
    await settle();
    failRequest(`/assets/tenants/${FALLBACK_TENANT}/theme.json`);

    await expect(loading).resolves.toBeUndefined();
    expect(service.snapshot).toEqual(defaultTheme());
  });

  it('treats a theme without branding as missing', async () => {
    const loading = service.load();
    await settle();
    httpMock.expectOne('/assets/tenants/dome/theme.json').flush({ content: { links: [] } });
    await settle();
    failRequest(`/assets/tenants/${FALLBACK_TENANT}/theme.json`);
    await loading;

    expect(service.snapshot?.branding.name).toBe(defaultTheme().branding.name);
  });

  it('uses the fallback tenant when the tenant cannot be resolved', async () => {
    tenantService.resolve.mockRejectedValue(new Error('custom-domain.json unavailable'));

    const loading = service.load();
    await settle();
    httpMock.expectOne(`/assets/tenants/${FALLBACK_TENANT}/theme.json`).flush(tenantTheme);
    await loading;

    expect(service.snapshot?.branding.name).toBe('Tenant');
  });

  it('does not abort when the stored language cannot be read', async () => {
    storage.get.mockRejectedValue(new Error('Database not created'));

    const loading = service.load();
    await settle();
    httpMock.expectOne('/assets/tenants/dome/theme.json').flush(tenantTheme);

    await expect(loading).resolves.toBeUndefined();
  });
});
