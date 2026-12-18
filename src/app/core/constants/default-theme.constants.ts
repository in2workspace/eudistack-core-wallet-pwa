import { Theme } from '../models/theme.model';

/** Fallback theme when no tenant theme can be loaded. Returns a new copy: ThemeService mutates it. */
export function defaultTheme(): Theme {
  return {
    tenantDomain: '',
    branding: {
      name: 'Wallet',
      primaryColor: '#001E8C',
      primaryContrastColor: '#ffffff',
      secondaryColor: '#132153',
      secondaryContrastColor: '#ffffff',
      logoUrl: null,
      logoDarkUrl: null,
      faviconUrl: null,
      pwaIconUrl: null,
    },
    content: {
      links: [],
      footer: null,
    },
    i18n: {
      defaultLang: 'es',
      available: ['es', 'en', 'ca'],
    },
  };
}
