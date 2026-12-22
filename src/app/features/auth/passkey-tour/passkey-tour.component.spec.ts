import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { PASSKEY_TOUR_STEP_MS, PASSKEY_TOUR_STEPS, PasskeyTourComponent } from './passkey-tour.component';
import { passkeyPlatform } from 'src/app/core/utils/device-proposal';

describe('PasskeyTourComponent ("Mira cómo es")', () => {
  let fixture: ComponentFixture<PasskeyTourComponent>;
  let tour: PasskeyTourComponent;

  function setReducedMotion(reduce: boolean): void {
    window.matchMedia = jest.fn().mockReturnValue({ matches: reduce }) as unknown as typeof window.matchMedia;
  }

  async function create(platform: 'mac' | 'windows' | 'other'): Promise<void> {
    await TestBed.configureTestingModule({
      schemas: [NO_ERRORS_SCHEMA],
      imports: [PasskeyTourComponent, TranslateModule.forRoot()],
    }).compileComponents();
    fixture = TestBed.createComponent(PasskeyTourComponent);
    fixture.componentRef.setInput('platform', platform);
    tour = fixture.componentInstance;
    fixture.detectChanges();
  }

  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(() => {
    jest.useFakeTimers();
    setReducedMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('shows the Mac window on a Mac, and the user can switch to Windows', async () => {
    await create('mac');

    expect(text()).toContain('passkey-tour.title-mac');
    expect(text()).toContain('passkey-tour.switch-to-windows');

    tour.switchPlatform();
    fixture.detectChanges();

    expect(tour.shown()).toBe('windows');
    expect(text()).toContain('passkey-tour.title-windows');
    expect(text()).toContain('passkey-tour.switch-to-mac');
  });

  it('draws the first window generic, because it depends on the browser', async () => {
    await create('mac');
    tour.goTo(1);
    fixture.detectChanges();

    expect(text()).toContain('passkey-tour.browser-window');
    expect(text()).toContain('passkey-tour.browser-create');
    expect(text()).toContain('passkey-tour.step-1-mac');
  });

  it('shows Windows Hello on Windows after the browser window', async () => {
    await create('windows');
    tour.goTo(2);
    fixture.detectChanges();

    expect(text()).toContain('passkey-tour.windows-hello');
    expect(text()).toContain('passkey-tour.step-2-windows');
  });

  it('has generic texts and no switch on other equipment', async () => {
    await create('other');

    expect(text()).toContain('passkey-tour.title-other');
    expect(tour.other()).toBeNull();
    expect(text()).not.toContain('passkey-tour.switch-to');
  });

  it('plays once on its own and stops on the last screen, in 12 seconds', async () => {
    await create('mac');
    expect(tour.playing()).toBe(true);

    jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * (PASSKEY_TOUR_STEPS + 2));

    expect(tour.step()).toBe(PASSKEY_TOUR_STEPS - 1);
    expect(tour.playing()).toBe(false);
    expect(PASSKEY_TOUR_STEP_MS * PASSKEY_TOUR_STEPS).toBeLessThanOrEqual(12000);
  });

  it('has one short line per screen, without step titles', async () => {
    await create('mac');

    expect(text()).toContain('passkey-tour.step-0-mac');
    expect(text()).not.toContain('-title');
    expect(text()).not.toContain('passkey-tour.next');
  });

  it('does not play on its own with reduced motion, and announces the line', async () => {
    setReducedMotion(true);
    await create('mac');

    jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * 3);

    expect(tour.step()).toBe(0);
    const caption = (fixture.nativeElement as HTMLElement).querySelector('.passkey-tour__caption');
    expect(caption?.getAttribute('aria-live')).toBe('polite');
  });

  it('does not announce the line while it plays', async () => {
    await create('mac');

    const caption = (fixture.nativeElement as HTMLElement).querySelector('.passkey-tour__caption');
    expect(caption?.getAttribute('aria-live')).toBe('off');
  });

  describe('switching the system plays the other tour from the start', () => {
    it('after the tour has played to the end', async () => {
      await create('mac');
      jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * PASSKEY_TOUR_STEPS);
      expect(tour.playing()).toBe(false);

      tour.switchPlatform();

      expect(tour.step()).toBe(0);
      expect(tour.playing()).toBe(true);
      jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS);
      expect(tour.step()).toBe(1);
    });

    it('after a dot stopped the play', async () => {
      await create('windows');
      tour.goTo(2);

      tour.switchPlatform();

      expect(tour.step()).toBe(0);
      jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS);
      expect(tour.step()).toBe(1);
    });

    it('while it plays, with a full first screen', async () => {
      await create('mac');
      jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS + PASSKEY_TOUR_STEP_MS / 2);

      tour.switchPlatform();
      jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS - 1);
      expect(tour.step()).toBe(0);
      jest.advanceTimersByTime(1);
      expect(tour.step()).toBe(1);
    });

    it('but not with reduced motion', async () => {
      setReducedMotion(true);
      await create('mac');

      tour.switchPlatform();
      jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * 3);

      expect(tour.step()).toBe(0);
      expect(tour.playing()).toBe(false);
    });
  });

  it('a dot shows its screen and stops the play; «Entendido» closes', async () => {
    await create('windows');
    const closed = jest.fn();
    tour.closed.subscribe(closed);

    const dots = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.passkey-tour__dot');
    expect(dots).toHaveLength(PASSKEY_TOUR_STEPS);
    dots[2].click();
    jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * 3);
    expect(tour.step()).toBe(2);

    tour.close();
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe('passkeyPlatform', () => {
  it('maps the equipment to the system window', () => {
    expect(passkeyPlatform({ type: 'desktop', equipment: 'Mac', browser: 'Edge' })).toBe('mac');
    expect(passkeyPlatform({ type: 'desktop', equipment: 'Windows', browser: 'Edge' })).toBe('windows');
    expect(passkeyPlatform({ type: 'mobile', equipment: 'iPhone', browser: 'Safari' })).toBe('other');
    expect(passkeyPlatform({ type: 'desktop', equipment: 'Linux', browser: 'Firefox' })).toBe('other');
  });
});
