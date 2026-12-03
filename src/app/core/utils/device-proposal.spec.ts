import { DeviceEnvironment, deviceName, isValidDeviceName, proposeDevice } from './device-proposal';

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadDesktopSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
};

function env(userAgent: string, overrides: Partial<DeviceEnvironment> = {}): DeviceEnvironment {
  return { userAgent, maxTouchPoints: 0, standalone: false, ...overrides };
}

describe('proposeDevice (EUD-15 FR-04)', () => {
  it.each([
    [UA.iphoneSafari, 0, 'mobile', 'iPhone · Safari'],
    [UA.ipadDesktopSafari, 5, 'tablet', 'iPad · Safari'],
    [UA.androidChrome, 0, 'mobile', 'Android · Chrome'],
    [UA.androidTablet, 0, 'tablet', 'Android · Chrome'],
    [UA.windowsEdge, 0, 'desktop', 'Windows · Edge'],
    [UA.macChrome, 0, 'desktop', 'Mac · Chrome'],
    [UA.linuxFirefox, 0, 'desktop', 'Linux · Firefox'],
    [UA.samsung, 0, 'mobile', 'Android · Samsung Internet'],
  ])('proposes the type and the name of %s', (userAgent, touchPoints, type, name) => {
    const proposal = proposeDevice(env(userAgent, { maxTouchPoints: touchPoints as number }));

    expect(proposal.type).toBe(type);
    expect(deviceName(proposal, 'App instalada')).toBe(name);
  });

  it('names the installed app instead of the browser', () => {
    const proposal = proposeDevice(env(UA.iphoneSafari, { standalone: true }));

    expect(deviceName(proposal, 'App instalada')).toBe('iPhone · App instalada');
  });

  it('prefers userAgentData when the browser has it', () => {
    const proposal = proposeDevice(env('Mozilla/5.0', {
      userAgentData: { mobile: false, platform: 'Windows', brands: [{ brand: 'Microsoft Edge', version: '130' }] },
    }));

    expect(proposal.type).toBe('desktop');
    expect(deviceName(proposal, 'App instalada')).toBe('Windows · Edge');
  });

  it('cuts a long proposal at 50 characters without splitting a character outside the BMP', () => {
    const name = deviceName({ type: 'desktop', equipment: '💻'.repeat(30), browser: '🌐'.repeat(30) }, 'App instalada');

    expect([...name]).toHaveLength(50);
    expect(isValidDeviceName(name)).toBe(true);
    expect(name.endsWith('🌐')).toBe(true);
  });
});

describe('isValidDeviceName (FR-04, FR-12)', () => {
  it.each([
    ['iPhone · Safari', true],
    ['a'.repeat(50), true],
    ['a'.repeat(51), false],
    ['', false],
    ['   ', false],
  ])('%s is valid: %s', (name, valid) => {
    expect(isValidDeviceName(name)).toBe(valid);
  });

  // The rule of the Wallet Unit Service (WalletInstance.normalizeDisplayName), on the name the app sends (trimmed).
  it.each([
    ['right-to-left override U+202E', 'Mac\u202Eiruf'],
    ['zero-width space U+200B', 'Mac\u200B· Chrome'],
    ['byte order mark U+FEFF inside', 'Mac\uFEFF· Chrome'],
    ['first strong isolate U+2068', 'Mac \u2068Chrome'],
    ['line separator U+2028', 'Mac\u2028Chrome'],
    ['paragraph separator U+2029', 'Mac\u2029Chrome'],
    ['control character', 'Mac\u0007Chrome'],
    ['tab inside', 'Mac\tChrome'],
  ])('rejects a name with a %s, as the service does', (_label, name) => {
    expect(isValidDeviceName(name)).toBe(false);
  });

  it.each([
    ['accents and emoji', 'Portátil de Núria 💻'],
    ['spaces and a tab around it, which are trimmed', '\t Mac · Chrome  '],
  ])('accepts a name with %s', (_label, name) => {
    expect(isValidDeviceName(name)).toBe(true);
  });
});
