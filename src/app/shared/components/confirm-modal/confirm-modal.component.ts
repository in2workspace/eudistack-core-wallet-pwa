import { Component, DestroyRef, Input, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule, ModalController } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, IonicModule, TranslateModule],
  templateUrl: './confirm-modal.component.html',
  styleUrls: ['./confirm-modal.component.scss'],
})
export class ConfirmModalComponent {
  @Input() public icon = 'help-circle-outline';
  @Input() public titleKey!: string;
  @Input() public titleParams: Record<string, unknown> = {};
  @Input() public descriptionKey!: string;
  @Input() public cancelKey!: string;
  @Input() public actionKey!: string;
  @Input() public actionVariant: 'primary' | 'danger' = 'primary';
  /**
   * Optional work done by the confirm button before the modal closes. While it runs, the button shows
   * {@link busyKey} with a wait indicator and nothing can be pressed; if it fails, {@link errorKey} is shown and
   * the modal stays open. Without it, confirm closes the modal right away with the role `confirm`.
   */
  @Input() public action?: () => Promise<void>;
  @Input() public busyKey?: string;
  @Input() public errorKey?: string;

  public readonly busy = signal(false);
  public readonly failed = signal(false);

  private readonly modalCtrl = inject(ModalController);
  /** Going back closes the modal while its work runs; a later dismiss would close whatever is on top by then. */
  private closed = false;

  public constructor() {
    inject(DestroyRef).onDestroy(() => (this.closed = true));
  }

  public onCancel(): void {
    if (this.busy()) return;
    void this.modalCtrl.dismiss(null, 'cancel');
  }

  public async onConfirm(): Promise<void> {
    if (this.busy()) return;
    if (!this.action) {
      await this.modalCtrl.dismiss(null, 'confirm');
      return;
    }
    this.busy.set(true);
    this.failed.set(false);
    try {
      await this.action();
    } catch {
      this.failed.set(true);
      return;
    } finally {
      this.busy.set(false);
    }
    if (this.closed) return;
    await this.modalCtrl.dismiss(null, 'confirm');
  }
}
