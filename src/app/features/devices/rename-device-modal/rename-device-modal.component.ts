import { Component, DestroyRef, Input, OnInit, computed, inject, signal } from '@angular/core';
import { IonicModule, ModalController } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { DEVICE_NAME_MAX_LENGTH, isValidDeviceName, limitDeviceName } from 'src/app/core/utils/device-proposal';

/**
 * "Renombrar dispositivo" (EUD-15 wireframe, FR-12): the wallet's modal look (the one of the shared confirm modal),
 * with the name field, its character counter under it, and Guardar disabled while the name is not valid. The field
 * never holds more than the maximum (EUD-334 QA). {@link save} does the rename: while it runs nothing can be
 * pressed, and if it fails the modal stays open with a message.
 */
@Component({
  selector: 'app-rename-device-modal',
  standalone: true,
  imports: [IonicModule, TranslateModule],
  templateUrl: './rename-device-modal.component.html',
  styleUrls: [
    '../../../shared/components/confirm-modal/confirm-modal.component.scss',
    './rename-device-modal.component.scss',
  ],
})
export class RenameDeviceModalComponent implements OnInit {
  @Input() public currentName = '';
  @Input({ required: true }) public save!: (name: string) => Promise<void>;

  public readonly maxLength = DEVICE_NAME_MAX_LENGTH;
  public readonly name = signal('');
  public readonly busy = signal(false);
  public readonly failed = signal(false);
  /** Characters as the user sees them (an emoji is one), the name trimmed as it is sent. */
  public readonly length = computed(() => [...this.name().trim()].length);
  public readonly valid = computed(() => isValidDeviceName(this.name()));

  private readonly modalCtrl = inject(ModalController);
  /** Going back closes the modal while its work runs; a later dismiss would close whatever is on top by then. */
  private closed = false;

  public constructor() {
    inject(DestroyRef).onDestroy(() => (this.closed = true));
  }

  public ngOnInit(): void {
    this.name.set(limitDeviceName(this.currentName));
  }

  public onInput(event: Event): void {
    const input = event.target as HTMLInputElement | HTMLIonInputElement;
    const typed = String(input.value ?? '');
    const limited = limitDeviceName(typed);
    if (limited !== typed) {
      input.value = limited;
    }
    this.name.set(limited);
    this.failed.set(false);
  }

  public onCancel(): void {
    if (this.busy()) return;
    void this.modalCtrl.dismiss(null, 'cancel');
  }

  public async onSave(): Promise<void> {
    if (this.busy() || !this.valid()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      await this.save(this.name().trim());
    } catch {
      this.failed.set(true);
      return;
    } finally {
      this.busy.set(false);
    }
    if (this.closed) return;
    void this.modalCtrl.dismiss(null, 'confirm');
  }
}
