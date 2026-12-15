import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { NativeDeepLinkService, toProtocolCallbackParams } from './native-deep-link.service';

jest.mock('@capacitor/app', () => ({
  App: { addListener: jest.fn().mockResolvedValue({ remove: jest.fn() }), getLaunchUrl: jest.fn() },
}));

describe('toProtocolCallbackParams', () => {
  it('sends a credential offer link as credential_offer_uri', () => {
    const url = 'openid-credential-offer://?credential_offer_uri=https%3A%2F%2Fissuer.example%2Foffer%2F1';
    expect(toProtocolCallbackParams(url)).toEqual({ credential_offer_uri: url });
  });

  it('sends a presentation request link as authorization_request', () => {
    const url = 'openid4vp://?client_id=x509_san_dns:verifier.example&request_uri=https%3A%2F%2Fverifier.example%2Fr';
    expect(toProtocolCallbackParams(url)).toEqual({ authorization_request: url });
  });

  it('ignores any other link', () => {
    expect(toProtocolCallbackParams('https://example.com/whatever')).toBeNull();
    expect(toProtocolCallbackParams('no-scheme')).toBeNull();
  });
});

describe('NativeDeepLinkService', () => {
  let router: { navigate: jest.Mock };

  beforeEach(() => {
    router = { navigate: jest.fn().mockResolvedValue(true) };
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: router }] });
    (App.addListener as jest.Mock).mockClear();
    (App.getLaunchUrl as jest.Mock).mockReset();
  });

  afterEach(() => jest.restoreAllMocks());

  it('does nothing on the web', async () => {
    jest.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    await TestBed.inject(NativeDeepLinkService).start();
    expect(App.addListener).not.toHaveBeenCalled();
  });

  it('opens the link the app was launched with', async () => {
    jest.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    (App.getLaunchUrl as jest.Mock).mockResolvedValue({ url: 'openid4vp://?request_uri=https%3A%2F%2Fv.example%2Fr' });

    await TestBed.inject(NativeDeepLinkService).start();

    expect(router.navigate).toHaveBeenCalledWith(['/protocol/callback'], {
      queryParams: { authorization_request: 'openid4vp://?request_uri=https%3A%2F%2Fv.example%2Fr' },
    });
  });

  it('opens links received while running, and only listens once', async () => {
    jest.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    (App.getLaunchUrl as jest.Mock).mockResolvedValue(undefined);
    const service = TestBed.inject(NativeDeepLinkService);

    await service.start();
    await service.start();
    const listener = (App.addListener as jest.Mock).mock.calls[0][1] as (e: { url: string }) => void;
    listener({ url: 'openid-credential-offer://?credential_offer_uri=x' });

    expect(App.addListener).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/protocol/callback'], {
      queryParams: { credential_offer_uri: 'openid-credential-offer://?credential_offer_uri=x' },
    });
  });
});
