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
    tour.next();
    fixture.detectChanges();

    expect(text()).toContain('passkey-tour.browser-window');
    expect(text()).toContain('passkey-tour.browser-create');
    expect(text()).toContain('passkey-tour.step-1-mac');
  });

  it('shows Windows Hello on Windows after the browser window', async () => {
    await create('windows');
    tour.next();
    tour.next();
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

  it('advances on its own and stops on the last screen, about 30 seconds in all', async () => {
    await create('mac');

    jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * (PASSKEY_TOUR_STEPS + 2));

    expect(tour.step()).toBe(PASSKEY_TOUR_STEPS - 1);
    expect(PASSKEY_TOUR_STEP_MS * PASSKEY_TOUR_STEPS).toBeLessThanOrEqual(30000);
  });

  it('does not advance on its own with reduced motion', async () => {
    setReducedMotion(true);
    await create('mac');

    jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * 3);

    expect(tour.step()).toBe(0);
  });

  it('stops advancing once the user moves, and closes on the last screen', async () => {
    await create('windows');
    const closed = jest.fn();
    tour.closed.subscribe(closed);

    tour.next();
    jest.advanceTimersByTime(PASSKEY_TOUR_STEP_MS * 3);
    expect(tour.step()).toBe(1);

    tour.previous();
    expect(tour.step()).toBe(0);

    for (let i = 0; i < PASSKEY_TOUR_STEPS; i++) tour.next();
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
