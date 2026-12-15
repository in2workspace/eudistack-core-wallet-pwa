import { Component, ElementRef, HostListener, Injector, OnDestroy, ViewChild, afterNextRender, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AlertController, IonContent, IonicModule } from '@ionic/angular';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { VcViewComponent } from '../../shared/components/vc-view/vc-view.component';
import { VCReply } from 'src/app/core/models/verifiable-credential-reply';
import { VerifiableCredential } from 'src/app/core/models/verifiable-credential';
import { VerifiableCredentialSubjectDataNormalizer } from 'src/app/core/models/verifiable-credential-subject-data-normalizer';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { getExtendedCredentialType, isValidCredentialType } from 'src/app/shared/helpers/get-credential-type.helpers';
import { Oid4vpEngineService } from 'src/app/core/protocol/oid4vp/oid4vp.engine.service';
import { TabBarVisibilityService } from 'src/app/core/services/tab-bar-visibility.service';
import { BrowserNavigationService } from 'src/app/core/services/browser-navigation.service';
import { PresentationDoneComponent } from '../presentation-done/presentation-done.component';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import {UserPreferencesService} from "../../shared/services/user-preferences.service";

interface TextPart {
  text: string;
  shield: boolean;
}

/**
 * The presentation screen is a request, not a list: the bottom tab bar is hidden while it is shown.
 * One valid credential: there is nothing to choose, so the confirmation alert opens at once over the request.
 * Several: the holder chooses one with its "Elegir" button, then confirms it in the same alert.
 * The alert is the consent; cancelling it with one credential leaves the request.
 */
@Component({
    selector: 'app-vc-selector',
    templateUrl: './vc-selector.page.html',
    styleUrls: ['./vc-selector.page.scss'],
    imports: [
        IonicModule,
        CommonModule,
        FormsModule,
        TranslateModule,
        VcViewComponent,
        PresentationDoneComponent,
    ]
})
export class VcSelectorPage implements OnDestroy {
  public credList: VerifiableCredential[] = [];
  /** Display name of each credential in `credList` (same order); empty until resolved. */
  public readonly credLabels = signal<string[]>([]);
  /** Index in `credList` of the credential in the confirmation alert; null while choosing. */
  public readonly selectedIndex = signal<number | null>(null);
  /** The share was started: ignores a second press while the presentation is built and sent. */
  public readonly sharing = signal(false);
  // Mobile scroll indicator (M-02): iOS Safari never shows a persistent, styleable
  // scrollbar (overlay-only, flashes during the gesture), so a single tall card can
  // fill the viewport and look like the only option. isScrollable/thumb* drive a
  // custom scrollbar surrogate rendered in ion-content's "fixed" slot.
  public isScrollable = false;
  public thumbHeightPct = 100;
  public thumbTopPct = 0;
  public executionResponse: any;
  public requesterDomain = '';
  public clientName = '';
  /** Verifier name from client_metadata.client_name only (no domain fallback). */
  private verifierName = '';
  public clientLogo = '';
  public needsFallback = false;
  public policyUri = '';
  public tosUri = '';
  public clientUri = '';
  /** The presentation was accepted and there is no verifier page to return to: show the success screen. */
  public readonly done = signal(false);

  public _VCReply: VCReply = {
    selectedVcList: [],
    state: '',
    nonce: '',
    redirectUri: '',
  };

  @ViewChild(IonContent) private readonly ionContent?: IonContent;
  @ViewChild('viewTitle') private readonly titleEl?: ElementRef<HTMLElement>;
  private scrollEl?: HTMLElement;

  private readonly loader = inject(LoaderService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastServiceHandler);
  private readonly translate = inject(TranslateService);
  private readonly oid4vpEngineService = inject(Oid4vpEngineService);
  private readonly tabBar = inject(TabBarVisibilityService);
  private readonly userPrefs = inject(UserPreferencesService);
  private readonly injector = inject(Injector);
  private readonly browserNavigation = inject(BrowserNavigationService);
  private readonly displayService = inject(CredentialDisplayService);
  private readonly alertController = inject(AlertController);
  /** The confirmation alert while it is open: closed with the page, so it never outlives the request. */
  private confirmAlert?: HTMLIonAlertElement;
  private destroyed = false;

  public constructor() {
      this.tabBar.hide();
      this.route.queryParams.pipe(takeUntilDestroyed()).subscribe((params) => {
        this.getExecutionParamsFromQueryParams(params);
        this.formatCredList();
        this.loadLabels();
        // The credential-list @for hasn't painted yet in this tick, so scrollHeight
        // would still reflect the previous (or empty) list — afterNextRender waits
        // for the browser to actually paint the new cards before measuring, unlike
        // a plain setTimeout(0). An explicit injector is required here because this
        // callback can also run outside the constructor's own injection context
        // (queryParams re-emitting later in the component's lifetime).
        afterNextRender(() => this.updateScrollIndicator(), { injector: this.injector });
    });
  }

  public getExecutionParamsFromQueryParams(params: Params){
      console.log('updating params in vc-selector');
      this.executionResponse = JSON.parse(params['executionResponse']);
      this._VCReply.redirectUri = this.executionResponse['redirectUri'];
      this._VCReply.state = this.executionResponse['state'];
      this._VCReply.nonce = this.executionResponse['nonce'];
      this._VCReply.clientId = this.executionResponse['clientId'];
      this._VCReply.dcqlQuery = this.executionResponse['dcqlQuery'];
      this.requesterDomain = this.extractDomain(this.executionResponse['clientId'] || this.executionResponse['redirectUri'] || '');
      this.extractConsentData();
  }

  private extractConsentData(): void {
    const metadata = this.executionResponse['clientMetadata'];
    const currentLocale = this.translate.currentLang || navigator.language || 'es';

    if (!metadata) {
      console.warn('ClientMetadata not found');
    }
    const metadataClientName = this.getMetadataValue(metadata, 'client_name', currentLocale, '');
    this._VCReply.clientName = metadataClientName;
    this.verifierName = metadataClientName;
    this.clientName = metadataClientName || this.requesterDomain;
    this.clientUri = this.getMetadataValue(metadata, 'client_uri', currentLocale, this.requesterDomain);
    this.policyUri = this.getMetadataValue(metadata, 'policy_uri', currentLocale, '');
    this.tosUri = this.getMetadataValue(metadata, 'tos_uri', currentLocale, '');
    this.clientLogo = this.getLogoByTheme(metadata, currentLocale);
  }

  private getMetadataValue(metadata: any, field: string, locale: string, fallback: string): string {
    if (!metadata) return fallback;
    const language = locale.split('-')[0];

    return (metadata.localizedClaims && metadata.localizedClaims[`${field}#${locale}`]) ||
      (metadata.localizedClaims && metadata.localizedClaims[`${field}#${language}`]) ||
      metadata[`${field}#${locale}`] ||
      metadata[`${field}#${language}`] ||
      metadata[field] ||
      fallback;
  }

  private getLogoByTheme(metadata: any, locale: string) {
    const lightLogo = this.getMetadataValue(metadata, 'logo_uri', locale, '');
    const darkLogo = this.getMetadataValue(metadata, 'logo_dark_uri', locale, '');
    const isDarkMode = this.userPrefs.darkMode();

    if (!isDarkMode && darkLogo !== '') {
      this.needsFallback = false;
      return darkLogo;
    }
    else if (isDarkMode && lightLogo !== '') {
      this.needsFallback = false;
      return lightLogo;
    }
    else {
      this.needsFallback = true;
      return lightLogo;
    }
  }

  /** Ionic lifecycle: the page can stay cached in the stack, so the tab bar follows enter and leave. */
  public ionViewWillEnter(): void {
    if (!this.done()) this.tabBar.hide();
  }

  public ionViewWillLeave(): void {
    this.tabBar.show();
  }

  public ngOnDestroy(): void {
    this.destroyed = true;
    void this.confirmAlert?.dismiss(undefined, 'page-left');
    this.tabBar.show();
  }

  public goBack(): void {
    this.router.navigate(['/tabs/credentials']);
  }

  private extractDomain(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  }

  // Normalize each credential, updating its credentialSubject property
  public formatCredList(){
    this.loader.addLoadingProcess();

    console.log('[VC-selector: Formatting credentials list...');
    const unNormalizedCredList: VerifiableCredential[] = this.executionResponse['selectableVcList'];
    const normalizer = new VerifiableCredentialSubjectDataNormalizer();
    try{
      this.credList = [...unNormalizedCredList]
        .reverse()
        .filter(cred => cred.lifeCycleStatus === 'VALID')
        .map(cred => {
          if (cred.credentialSubject) {
            const credType = getExtendedCredentialType(cred);
            if(isValidCredentialType(credType)){
              cred.credentialSubject = normalizer.normalizeLearCredentialSubject(cred.credentialSubject, credType);
            }
          }
          return cred;
        });
    }catch(err){
      console.error('Error normalizing credential list.');
      console.error(err);
      this.toastService.showErrorAlertByTranslateLabel("errors.loading-VCs");
    }finally{
      this.loader.removeLoadingProcess();
    }
  }

  /** Resolves the display name of every credential, then asks for the confirmation at once when there is only one. */
  private loadLabels(): void {
    const list = this.credList;
    this.selectedIndex.set(null);
    this.credLabels.set([]);
    void Promise.all(list.map((cred) => this.credentialLabel(cred))).then((labels) => {
      if (list !== this.credList) return; // a newer list replaced this one
      this.credLabels.set(labels);
      this.afterViewChange(false);
      if (list.length === 1) void this.choose(0);
    });
  }

  private async credentialLabel(cred: VerifiableCredential): Promise<string> {
    let name = '';
    try {
      name = await this.displayService.getDisplayName(cred);
    } catch {
      name = '';
    }
    return name || this.translate.instant('vc-selector.credential-fallback');
  }

  /** What the screen shows: the empty state, the choice among several, or the request of the only one. */
  public get view(): 'empty' | 'loading' | 'choose' | 'single' {
    if (this.credList.length === 0) return 'empty';
    if (this.credLabels().length !== this.credList.length) return 'loading';
    return this.hasSeveral ? 'choose' : 'single';
  }

  public get selectedCred(): VerifiableCredential | undefined {
    const index = this.selectedIndex();
    return index === null ? undefined : this.credList[index];
  }

  public get selectedLabel(): string {
    const index = this.selectedIndex();
    return index === null ? '' : (this.credLabels()[index] ?? '');
  }

  public get hasSeveral(): boolean {
    return this.credList.length > 1;
  }

  /** Verifier name shown in the sentence and on the button: client_name only, with a plain fallback. */
  public get verifierLabel(): string {
    return this.verifierName || this.translate.instant('vc-selector.verifier-fallback');
  }

  public get shareButtonLabel(): string {
    return this.verifierName
      ? this.translate.instant('vc-selector.share-button', { verifier: this.verifierName })
      : this.translate.instant('vc-selector.share-button-fallback');
  }

  /**
   * Title split in parts so the verifier and credential names stay shielded with translate="no"
   * (credential provenance, EUD-142 AD-3/AD-4) and are never rendered as HTML.
   */
  public get titleParts(): TextPart[] {
    const key = this.view === 'single' ? 'vc-selector.request-title-one' : 'vc-selector.request-title-many';
    return this.shieldedParts(key, this.clientName || this.translate.instant('vc-selector.request-title-fallback'), this.credLabels()[0] ?? '');
  }

  private shieldedParts(key: string, verifierText: string, credentialText: string): TextPart[] {
    const verifier = '\u0001V\u0001';
    const credential = '\u0001C\u0001';
    const raw: string = this.translate.instant(key, { verifier, credential }) ?? '';
    const names: Record<string, string> = { [verifier]: verifierText, [credential]: credentialText };
    return raw
      .split(/(\u0001[VC]\u0001)/)
      .filter((part) => part !== '')
      .map((part) => (part in names ? { text: names[part], shield: true } : { text: part, shield: false }));
  }

  public chooseLabel(index: number): string {
    return this.translate.instant('vc-selector.choose-button-named', { credential: this.credLabels()[index] });
  }

  /**
   * Opens the confirmation alert for the credential at `index`. "Compartir con …" shares it;
   * "Cancelar" goes back to the choice, or leaves the request when it was the only credential.
   */
  public async choose(index: number): Promise<void> {
    if (this.sharing() || this.selectedIndex() !== null) return;
    this.selectedIndex.set(index);
    const credential = this.selectedLabel;
    const alert = await this.alertController.create({
      header: this.translate.instant('vc-selector.share-title', { credential }),
      message: this.translate.instant('vc-selector.share-message', { credential, verifier: this.verifierLabel }),
      backdropDismiss: false,
      buttons: [
        { text: this.translate.instant('vc-selector.cancel'), role: 'cancel' },
        { text: this.shareButtonLabel, role: 'confirm' },
      ],
    });
    if (this.destroyed) return;
    this.confirmAlert = alert;
    await alert.present();
    const { role } = await alert.onDidDismiss();
    this.confirmAlert = undefined;
    if (this.destroyed) return;
    if (role === 'confirm') {
      await this.share();
      return;
    }
    this.selectedIndex.set(null);
    if (this.hasSeveral) this.afterViewChange(true);
    else this.goBack();
  }

  /** Re-measures the scroll indicator and, when the view changed, moves focus to the title. */
  private afterViewChange(focusTitle: boolean): void {
    afterNextRender(() => {
      if (focusTitle) this.titleEl?.nativeElement.focus();
      void this.updateScrollIndicator();
    }, { injector: this.injector });
  }

  /** Builds and sends the presentation of the confirmed credential; ignores a second call while it runs. */
  public async share(): Promise<void> {
    const cred = this.selectedCred;
    if (!cred || this.sharing()) return;
    this.sharing.set(true);
    this._VCReply.selectedVcList = [cred];
    this.loader.addLoadingProcess();
    try {
      const { redirectUri } = await this.oid4vpEngineService.buildVerifiablePresentationWithSelectedVCs(this._VCReply);

      if (redirectUri) {
        // Same-device: OpenID4VP 1.0 §8.2 — the whole tab goes to the Verifier's page.
        // `sharing` stays true: the page is being left and must not send twice.
        this.browserNavigation.follow(redirectUri);
      } else {
        this.tabBar.show();
        this.done.set(true);
      }
    } catch (err) {
      this.sharing.set(false);
      this.selectedIndex.set(null);
      this.handleError(err);
    } finally {
      this.loader.removeLoadingProcess();
    }
  }

  private async handleError(err: any) {
    console.error(err);
    void this.router.navigate(['/tabs/credentials']);
  }

  public goToCredentials(): void {
    void this.router.navigate(['/tabs/credentials']);
  }

  @HostListener('window:resize')
  public onWindowResize(): void {
    void this.updateScrollIndicator();
  }

  public onContentScroll(): void {
    void this.updateScrollIndicator();
  }

  // Safety net for the initial afterNextRender measure: the card-slide-up entrance
  // animation is staggered per card (nth-child delay), so on a long list the last
  // card can still be growing/settling into place after the first paint. Re-measure
  // once every card's entrance animation has finished.
  public onEntranceAnimationEnd(): void {
    void this.updateScrollIndicator();
  }

  private async updateScrollIndicator(): Promise<void> {
    if (!this.scrollEl) {
      if (!this.ionContent) return;
      try {
        this.scrollEl = await this.ionContent.getScrollElement();
      } catch {
        // ion-content's native element may not be upgraded/ready yet (e.g. right
        // after afterNextRender's first paint on a slow device) — safe to no-op
        // and retry on the next scroll/resize/animationend tick.
        return;
      }
    }

    const { scrollTop, scrollHeight, clientHeight } = this.scrollEl;
    const overflow = scrollHeight - clientHeight;
    this.isScrollable = overflow > 1;
    if (!this.isScrollable) return;

    const minThumbPct = 12;
    this.thumbHeightPct = Math.max((clientHeight / scrollHeight) * 100, minThumbPct);
    this.thumbTopPct = (scrollTop / overflow) * (100 - this.thumbHeightPct);
  }

}
