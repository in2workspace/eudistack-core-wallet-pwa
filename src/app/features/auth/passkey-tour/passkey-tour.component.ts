import { Component, OnDestroy, OnInit, computed, input, output, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { PasskeyPlatform } from 'src/app/core/utils/device-proposal';

/** Screens of the tour: the button, the system window, the gesture and the result. */
export const PASSKEY_TOUR_STEPS = 4;

/** Time on each screen. Four screens take about 30 seconds. */
export const PASSKEY_TOUR_STEP_MS = 7000;

/**
 * "Mira cómo es": a short animation of what creating a passkey looks like on this kind of equipment (the Mac
 * window with Touch ID, Windows Hello with the PIN, or a generic one). The pictures are drawings, not screenshots,
 * so they do not go out of date when the system changes. It advances on its own and stops on the last screen; with
 * reduced motion it does not advance on its own. The user can switch between Mac and Windows.
 */
@Component({
  selector: 'app-passkey-tour',
  templateUrl: './passkey-tour.component.html',
  styleUrls: ['../login/login.page.scss', './passkey-tour.component.scss'],
  imports: [IonicModule, TranslateModule],
})
export class PasskeyTourComponent implements OnInit, OnDestroy {
  /** The equipment the wallet detected. */
  public readonly platform = input<PasskeyPlatform>('other');
  public readonly closed = output<void>();

  public readonly step = signal(0);
  public readonly shown = computed<PasskeyPlatform>(() => this.override() ?? this.platform());
  /** The other system the user can switch to, or `null` for equipment that is neither a Mac nor a Windows PC. */
  public readonly other = computed<PasskeyPlatform | null>(() => {
    const shown = this.shown();
    if (shown === 'mac') return 'windows';
    if (shown === 'windows') return 'mac';
    return null;
  });
  public readonly last = computed(() => this.step() === PASSKEY_TOUR_STEPS - 1);
  public readonly dots = Array.from({ length: PASSKEY_TOUR_STEPS }, (_, i) => i);

  private readonly override = signal<PasskeyPlatform | null>(null);
  private timer: ReturnType<typeof setInterval> | null = null;

  public ngOnInit(): void {
    if (!prefersReducedMotion()) {
      this.timer = setInterval(() => this.advance(), PASSKEY_TOUR_STEP_MS);
    }
  }

  public ngOnDestroy(): void {
    this.stop();
  }

  public next(): void {
    this.stop();
    if (this.last()) {
      this.closed.emit();
      return;
    }
    this.step.update(s => s + 1);
  }

  public previous(): void {
    this.stop();
    this.step.update(s => Math.max(0, s - 1));
  }

  public switchPlatform(): void {
    const other = this.other();
    if (!other) return;
    this.override.set(other);
    this.step.set(0);
  }

  private advance(): void {
    if (this.last()) {
      this.stop();
      return;
    }
    this.step.update(s => s + 1);
  }

  private stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
