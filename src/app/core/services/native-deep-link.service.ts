import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

/** Query parameters that /protocol/callback understands, as the web app receives them. */
export type ProtocolCallbackParams = { credential_offer_uri: string } | { authorization_request: string };

const OFFER_SCHEMES = ['openid-credential-offer:'];
const PRESENTATION_SCHEMES = ['openid4vp:', 'haip:', 'eudi-openid4vp:'];

/** /protocol/callback params for an offer or presentation link, or null. */
export function toProtocolCallbackParams(url: string): ProtocolCallbackParams | null {
  const scheme = url.slice(0, url.indexOf(':') + 1).toLowerCase();
  if (!scheme) return null;
  if (OFFER_SCHEMES.includes(scheme)) return { credential_offer_uri: url };
  if (PRESENTATION_SCHEMES.includes(scheme)) return { authorization_request: url };
  return null;
}

/** Native app: routes links opened from other apps (appUrlOpen / launch URL) to /protocol/callback. */
@Injectable({ providedIn: 'root' })
export class NativeDeepLinkService {
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private started = false;

  async start(): Promise<void> {
    if (this.started || !Capacitor.isNativePlatform()) return;
    this.started = true;

    await App.addListener('appUrlOpen', ({ url }) => this.open(url));
    try {
      const launch = await App.getLaunchUrl();
      if (launch?.url) this.open(launch.url);
    } catch {
      // No launch URL: the app was opened from its icon.
    }
  }

  open(url: string): void {
    const queryParams = toProtocolCallbackParams(url);
    if (!queryParams) return;
    this.zone.run(() => void this.router.navigate(['/protocol/callback'], { queryParams }));
  }
}
