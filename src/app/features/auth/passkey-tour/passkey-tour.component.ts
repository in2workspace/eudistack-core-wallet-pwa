import { Component, OnDestroy, OnInit, computed, input, output, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { PasskeyPlatform } from 'src/app/core/utils/device-proposal';

/** Screens of the tour: the button, the system window, the gesture and the result. */
export const PASSKEY_TOUR_STEPS = 4;

/** Time on each screen. The four screens take 12 seconds. */
export const PASSKEY_TOUR_STEP_MS = 3000;

/**
 * "Mira cómo es": a short animation of what creating a passkey looks like on this kind of equipment (the Mac
 * window with Touch ID, Windows Hello with the PIN, or a generic one). The pictures are drawings, not screenshots,
 * so they do not go out of date when the system changes. Each screen has one short line: the drawing shows the rest.
 * It plays once on its own and stops on the last screen. A dot shows a screen and stops the play; with reduced motion
 * it does not play on its own. The user can switch between Mac and Windows.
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
  /** True while it plays on its own: the caption is then not announced on every change. */
  public readonly playing = signal(false);
  public readonly dots = Array.from({ length: PASSKEY_TOUR_STEPS }, (_, i) => i);

  private readonly override = signal<PasskeyPlatform | null>(null);
  private timer: ReturnType<typeof setInterval> | null = null;

  public ngOnInit(): void {
    this.play();
  }

  public ngOnDestroy(): void {
    this.stop();
  }

  /** A dot: shows that screen and stops the play. */
  public goTo(step: number): void {
    this.stop();
    this.step.set(Math.min(Math.max(0, step), PASSKEY_TOUR_STEPS - 1));
  }

  /** «Entendido». */
  public close(): void {
    this.stop();
    this.closed.emit();
  }

  public switchPlatform(): void {
    const other = this.other();
    if (!other) return;
    this.override.set(other);
    this.step.set(0);
    this.play();
  }

  private play(): void {
    this.stop();
    if (prefersReducedMotion()) return;
    this.playing.set(true);
    this.timer = setInterval(() => this.advance(), PASSKEY_TOUR_STEP_MS);
  }

  private advance(): void {
    if (this.last()) {
      this.stop();
      return;
    }
    this.step.update(s => s + 1);
  }

  private stop(): void {
    this.playing.set(false);
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
