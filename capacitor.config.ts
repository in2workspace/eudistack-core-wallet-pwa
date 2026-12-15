import { CapacitorConfig } from '@capacitor/cli';

// WALLET_APP_URL: the app loads the tenant's hosted wallet. Passkeys only work with the page on the RP
// domain (Android rejects https://localhost), so this is the delivery mode; offline.html is shown when
// it cannot be reached. Without it, the bundled build uses assets/env.js (scripts/android-env.js).
const appUrl = process.env['WALLET_APP_URL'] || '';
if (appUrl && !/^https:\/\/[^/\s]+/.test(appUrl)) {
  throw new Error('WALLET_APP_URL must be an https URL');
}

const config: CapacitorConfig = {
  appId: process.env['WALLET_APP_ID'] || 'es.altia.wallet',
  appName: 'Wallet',
  webDir: 'www/browser',
  server: {
    androidScheme: 'https',
    hostname: 'localhost',
    ...(appUrl ? { url: appUrl, cleartext: false, errorPath: 'offline.html' } : {}),
  },
  plugins: {
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
    StatusBar: { overlaysWebView: false },
  },
};

export default config;
