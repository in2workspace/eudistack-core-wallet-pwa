import { Component, inject, Input, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule, ModalController } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { OtpInputComponent } from '../otp-input/otp-input.component';

const MAX_BOXES = 8;

@Component({
  selector: 'app-tx-code-modal',
  standalone: true,
  imports: [CommonModule, IonicModule, TranslateModule, OtpInputComponent],
  template: `
    <div class="tx-code-content">
      <div class="tx-code-header">
        <ion-icon name="lock-closed-outline" class="tx-code-icon"></ion-icon>
        <h2>{{ header }}</h2>
      </div>

      @if (description) {
        <p class="tx-code-description">{{ description }}</p>
      }

      @if (usesBoxes) {
        <app-otp-input
          #txCodeRef
          [length]="txCodeLength!"
          [inputMode]="inputMode"
          [autofocus]="true"
          [error]="!!error"
          (completed)="onCompleted($event)"
          (changed)="onChanged($event)"
        ></app-otp-input>
      } @else {
        <!-- A code of unknown or long length is typed in one field. -->
        <input
          class="tx-code-free-input"
          type="text"
          [attr.inputmode]="inputMode"
          [attr.maxlength]="txCodeLength"
          [attr.aria-label]="header"
          [value]="code"
          autocomplete="one-time-code"
          autocapitalize="off"
          spellcheck="false"
          (input)="onFreeInput($event)"
          (keydown.enter)="submit()"
        />
      }

      @if (remainingSeconds > 0) {
        <p class="tx-code-counter">
          {{ 'confirmation.time-remaining' | translate }}: <strong>{{ remainingSeconds }}s</strong>
        </p>
      }

      @if (error) {
        <p class="tx-code-error">{{ error }}</p>
      }

      <div class="tx-code-actions">
        <button class="tx-code-btn tx-code-btn-cancel" (click)="onCancel()">
          {{ 'confirmation.cancel' | translate }}
        </button>
        <button
          type="button"
          class="tx-code-btn tx-code-btn-confirm"
          [disabled]="!canSubmit"
          (click)="submit()"
        >
          {{ 'confirmation.validate' | translate }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    .tx-code-content {
      padding: 32px 24px;
      text-align: center;
    }

    .tx-code-header {
      margin-bottom: 16px;

      ion-icon.tx-code-icon {
        font-size: 40px;
        color: var(--neutral-medium);
        margin-bottom: 8px;
      }

      h2 {
        font-size: 1.25rem;
        font-weight: 700;
        color: var(--text-primary, #1A1A2E);
        margin: 0;
      }
    }

    .tx-code-description {
      font-size: 0.9rem;
      color: var(--text-secondary, #6B7280);
      margin: 0 0 20px;
      line-height: 1.4;
    }

    .tx-code-free-input {
      width: 100%;
      max-width: 320px;
      height: 54px;
      padding: 0 12px;
      border: 2px solid var(--action-secondary-hover, #E5E7EB);
      border-radius: 12px;
      background: var(--surface-page, #F5F7FA);
      font-size: 1.2rem;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-align: center;
      color: var(--text-primary, #1A1A2E);
      box-sizing: border-box;
    }

    .tx-code-counter {
      font-size: 0.85rem;
      color: var(--text-secondary, #6B7280);
      margin: 16px 0 0;
    }

    .tx-code-error {
      font-size: 0.85rem;
      color: var(--status-error, #DC2626);
      margin: 12px 0 0;
      font-weight: 500;
    }

    .tx-code-actions {
      display: flex;
      justify-content: center;
      gap: 12px;
      margin-top: 20px;
    }

    .tx-code-btn {
      padding: 10px 24px;
      border-radius: var(--radius-md, 8px);
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.2s;

      &:hover:not(:disabled) { opacity: 0.85; }

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    .tx-code-btn-confirm {
      background: var(--primary-color);
      color: var(--primary-contrast-color);
      border: 0;
    }

    @media (max-width: 480px) {
      .tx-code-actions {
        flex-direction: column-reverse;
      }

      .tx-code-btn {
        width: 100%;
      }
    }

    .tx-code-btn-cancel {
      background: var(--action-secondary, #F3F4F6);
      color: var(--action-secondary-text, #374151);
      border: 1px solid var(--border-default, #D1D5DB);
    }
  `],
})
export class TxCodeModalComponent {
  @ViewChild('txCodeRef') otpInput?: OtpInputComponent;

  @Input() header = 'PIN';
  @Input() description = '';
  /** The tx_code `length` of the offer; null when the offer does not say. */
  @Input() txCodeLength: number | null = 6;
  /** The tx_code `input_mode` of the offer. */
  @Input() inputMode: 'numeric' | 'text' = 'numeric';
  @Input() timeoutSeconds = 55;

  remainingSeconds = 0;
  error = '';
  code = '';
  private interval: ReturnType<typeof globalThis.setInterval> | undefined;
  private readonly modalCtrl = inject(ModalController);

  /** One box per character only for short codes of known length. */
  get usesBoxes(): boolean {
    return this.txCodeLength != null && this.txCodeLength > 0 && this.txCodeLength <= MAX_BOXES;
  }

  get canSubmit(): boolean {
    return this.txCodeLength != null && this.txCodeLength > 0
      ? this.code.length === this.txCodeLength
      : this.code.length > 0;
  }

  ionViewDidEnter(): void {
    this.remainingSeconds = this.timeoutSeconds;
    this.startCountdown();
  }

  ionViewWillLeave(): void {
    this.clearCountdown();
  }

  onChanged(value: string): void {
    this.code = value;
    this.error = '';
  }

  onFreeInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = this.inputMode === 'text' ? input.value.replace(/\s/g, '') : input.value.replace(/\D/g, '');
    input.value = value;
    this.onChanged(value);
  }

  submit(): void {
    if (this.canSubmit) {
      this.onCompleted(this.code);
    }
  }

  onCompleted(code: string): void {
    this.clearCountdown();
    this.modalCtrl.dismiss({ txCode: code }, 'confirm');
  }

  onCancel(): void {
    this.clearCountdown();
    this.modalCtrl.dismiss(null, 'cancel');
  }

  private startCountdown(): void {
    if (this.timeoutSeconds <= 0) return;

    this.interval = globalThis.setInterval(() => {
      this.remainingSeconds--;
      if (this.remainingSeconds <= 0) {
        this.clearCountdown();
        this.modalCtrl.dismiss(null, 'timeout');
      }
    }, 1000);
  }

  private clearCountdown(): void {
    if (this.interval != null) {
      globalThis.clearInterval(this.interval);
      this.interval = undefined;
    }
  }
}
