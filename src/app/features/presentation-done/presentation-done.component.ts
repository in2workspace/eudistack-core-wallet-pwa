import { Component, output } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';

/**
 * Shown after the Authorization Response was accepted and the Verifier gave no `redirect_uri`
 * (cross-device: the request came from a QR on another device). Same layout and styles as the other auth pages.
 */
@Component({
  selector: 'app-presentation-done',
  templateUrl: './presentation-done.component.html',
  styleUrls: ['../auth/login/login.page.scss'],
  imports: [IonicModule, TranslateModule],
})
export class PresentationDoneComponent {
  public readonly continue = output<void>();
}
