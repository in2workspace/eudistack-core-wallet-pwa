import { Component, HostListener, Injector, ViewChild, afterNextRender, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AlertController, IonContent, IonicModule } from '@ionic/angular';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { VcViewComponent } from '../../shared/components/vc-view/vc-view.component';
import { HighlightPlaceholderPipe } from '../../shared/pipes/highlight-placeholder.pipe';
import { VCReply } from 'src/app/core/models/verifiable-credential-reply';
import { VerifiableCredential } from 'src/app/core/models/verifiable-credential';
import { VerifiableCredentialSubjectDataNormalizer } from 'src/app/core/models/verifiable-credential-subject-data-normalizer';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { getExtendedCredentialType, isValidCredentialType } from 'src/app/shared/helpers/get-credential-type.helpers';
import { Oid4vpEngineService } from 'src/app/core/protocol/oid4vp/oid4vp.engine.service';
import {UserPreferencesService} from "../../shared/services/user-preferences.service";
import { PresentationRequestStore } from 'src/app/core/protocol/oid4vp/presentation-request.store';
import { CredentialCacheService } from 'src/app/shared/services/credential-cache.service';
import { DisclosureSelectionService } from 'src/app/core/protocol/oid4vp/disclosure-selection.service';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import { DisplayField } from 'src/app/core/models/display-field.model';
import { LoggerService } from 'src/app/core/services/logger.service';

// todo: show only VCs with powers to login
// todo: if user has only one VC, use this directly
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
        HighlightPlaceholderPipe,
    ]
})
export class VcSelectorPage {
  public isClick: boolean[] = [];
  /** True from the first tap on "Send" until that presentation ends; blocks a second one. */
  public readonly sending = signal(false);
  public credList: VerifiableCredential[] = [];
  public credDataList: VerifiableCredential[] = [];
  public size = 300;
  // Mobile scroll indicator (M-02): iOS Safari never shows a persistent, styleable
  // scrollbar (overlay-only, flashes during the gesture), so a single tall card can
  // fill the viewport and look like the only option. isScrollable/thumb* drive a
  // custom scrollbar surrogate rendered in ion-content's "fixed" slot.
  public isScrollable = false;
  public thumbHeightPct = 100;
  public thumbTopPct = 0;
  public executionResponse: any;
  public requesterDomain = '';
  public userName = '';
  public isAlertOpen = false;
  public errorAlertOpen = false;
  public sendCredentialAlert = false;
  public clientName = '';
  public clientLogo = '';
  public needsFallback = false;
  public policyUri = '';
  public tosUri = '';
  public clientUri = '';
  /** Host the presentation will be posted to, always shown to the user. */
  public responseDomain = '';
  /** False when the verifier's certificate is not anchored in the configured trust list. */
  public verifierTrusted = false;
  private currentRequestId: string | null = null;
  /** Selected card (preselected when there is only one). */
  public selectedIndex: number | null = null;
  /** What the chosen credential will reveal: the requested claims, or the whole credential. */
  public sharedFields: DisplayField[] = [];
  public sharesWholeCredential = false;

  public _VCReply: VCReply = {
    selectedVcList: [],
    state: '',
    nonce: '',
    redirectUri: '',
  };

  @ViewChild(IonContent) private readonly ionContent?: IonContent;
  private scrollEl?: HTMLElement;

  private readonly alertController = inject(AlertController);
  private readonly loader = inject(LoaderService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastServiceHandler);
  private readonly translate = inject(TranslateService);
  private readonly oid4vpEngineService = inject(Oid4vpEngineService);
  private readonly userPrefs = inject(UserPreferencesService);
  private readonly injector = inject(Injector);
  private readonly presentationRequestStore = inject(PresentationRequestStore);
  private readonly credentialCacheService = inject(CredentialCacheService);
  private readonly disclosureSelection = inject(DisclosureSelectionService);
  private readonly credentialDisplay = inject(CredentialDisplayService);
  private readonly logger = inject(LoggerService);

  public constructor() {
      this.route.queryParams.pipe(takeUntilDestroyed()).subscribe((params) => {
        if (params['requestId'] && params['requestId'] === this.currentRequestId) return;
        if (!this.getExecutionParamsFromQueryParams(params)) return;
        this.formatCredList();
        this.resetIsClickList();
        // The credential-list @for hasn't painted yet in this tick, so scrollHeight
        // would still reflect the previous (or empty) list — afterNextRender waits
        // for the browser to actually paint the new cards before measuring, unlike
        // a plain setTimeout(0). An explicit injector is required here because this
        // callback can also run outside the constructor's own injection context
        // (queryParams re-emitting later in the component's lifetime).
        afterNextRender(() => this.updateScrollIndicator(), { injector: this.injector });
    });
  }

  /** Loads the validated request by its one-time id; otherwise back to the list. */
  public getExecutionParamsFromQueryParams(params: Params): boolean {
      const requestId = typeof params['requestId'] === 'string' ? params['requestId'] : null;
      const request = this.presentationRequestStore.take(requestId);
      if (!request) {
        this.logger.warn('[VC-selector] No validated presentation request for this link');
        void this.router.navigate(['/tabs/credentials']);
        this.toastService.showErrorAlertByTranslateLabel('errors.invalid-presentation-request');
        return false;
      }
      this.currentRequestId = requestId;
      const ownCredentials = this.credentialCacheService.getAll()
        .filter((c) => request.credentialIds.includes(c.id))
        .map((c) => JSON.parse(JSON.stringify(c)) as VerifiableCredential);
      this.executionResponse = {
        redirectUri: request.responseUri,
        state: request.state,
        nonce: request.nonce,
        clientId: request.clientId,
        dcqlQuery: request.dcqlQuery,
        clientMetadata: request.clientMetadata,
        selectableVcList: ownCredentials,
      };
      this.verifierTrusted = request.verifierTrusted;
      this.responseDomain = this.extractDomain(request.responseUri);
      this._VCReply.redirectUri = this.executionResponse['redirectUri'];
      this._VCReply.state = this.executionResponse['state'];
      this._VCReply.nonce = this.executionResponse['nonce'];
      this._VCReply.clientId = this.executionResponse['clientId'];
      this._VCReply.dcqlQuery = this.executionResponse['dcqlQuery'];
      this.requesterDomain = this.verifierDomain(request.clientId) || this.responseDomain;
      this.extractConsentData();
      return true;
  }

  private extractConsentData(): void {
    const metadata = this.executionResponse['clientMetadata'];
    const currentLocale = this.translate.currentLang || navigator.language || 'es';

    if (!metadata) {
      this.logger.warn('[VC-selector] ClientMetadata not found');
    }
    const metadataClientName = this.getMetadataValue(metadata, 'client_name', currentLocale, '');
    this._VCReply.clientName = metadataClientName;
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

  public goBack(): void {
    this.router.navigate(['/tabs/credentials']);
  }

  /** Domain the verifier is identified by: the x509_san_dns name, or the host of an https client_id. */
  private verifierDomain(clientId: string): string {
    const san = /^x509_san_dns:(.+)$/.exec(clientId);
    if (san) return san[1];
    return /^https?:\/\//.test(clientId) ? this.extractDomain(clientId) : '';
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

    this.logger.debug('[VC-selector] Formatting credentials list');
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
      this.logger.error('[VC-selector] Error normalizing credential list');
      this.toastService.showErrorAlertByTranslateLabel("errors.loading-VCs");
    }finally{
      this.loader.removeLoadingProcess();
    }
  }

  public resetIsClickList(){
    this.isClick = this.credList.map(() => false);
    this.selectedIndex = this.credList.length === 1 ? 0 : null;
    void this.updateSharedFields();
  }

  public selectCard(index: number): void {
    this.selectedIndex = index;
    void this.updateSharedFields();
  }

  /** What "Send" will reveal for the chosen card. */
  private async updateSharedFields(): Promise<void> {
    const cred = this.selectedIndex === null ? undefined : this.credList[this.selectedIndex];
    this.sharedFields = [];
    this.sharesWholeCredential = false;
    if (!cred) return;

    const isSdJwt = (this.credentialCacheService.extractSignedJwt(cred) ?? '').includes('~');
    const paths = isSdJwt ? this.disclosureSelection.requestedClaimPaths(this._VCReply.dcqlQuery, cred) : null;
    if (!paths) {
      this.sharesWholeCredential = true;
      return;
    }
    let fields: DisplayField[] = [];
    try {
      const meta = await this.credentialDisplay.resolveMetadata(cred);
      fields = this.credentialDisplay.buildRequestedFields(cred.credentialSubject, meta, paths);
    } catch (err) {
      this.logger.warn('[VC-selector] Could not label the requested claims');
    }
    // The holder may have picked another card while the metadata was loading.
    if (this.selectedIndex !== null && this.credList[this.selectedIndex] === cred) {
      this.sharedFields = fields;
    }
  }

  public sendSelected(): void {
    const cred = this.selectedIndex === null ? undefined : this.credList[this.selectedIndex];
    if (cred && !this.sending()) {
      void this.sendCred(cred);
    }
  }

  public isClicked(index: number) {
    return this.isClick[index];
  }

  public async sendCred(cred: VerifiableCredential): Promise<void> {
    // One presentation at a time; a second tap (or another card) is ignored until it ends.
    if (this.sending()) return;
    this.sending.set(true);
    try {
      await this.confirmAndSend(cred);
    } finally {
      this.sending.set(false);
    }
  }

  private async confirmAndSend(cred: VerifiableCredential): Promise<void> {
    const verifier = this.clientName || this.responseDomain;
    const alert = await this.alertController.create({
      header: this.translate.instant('confirmation.header'),
      message: verifier && verifier !== this.responseDomain
        ? this.translate.instant('vc-selector.send-confirm-message', { verifier, domain: this.responseDomain })
        : this.translate.instant('vc-selector.send-confirm-message-domain', { domain: this.responseDomain }),
      buttons: [
        {
          text: this.translate.instant('confirmation.cancel'),
          role: 'cancel',
        },
        {
          text: this.translate.instant('confirmation.ok'),
          role: 'ok',
        },
      ],
    });

    await alert.present();
    const result = await alert.onDidDismiss();

    if (result.role === 'ok') {
      const reply: VCReply = { ...this._VCReply, selectedVcList: [cred] };
      this.loader.addLoadingProcess();
      try {
        await this.oid4vpEngineService.buildVerifiablePresentationWithSelectedVCs(reply);

        void this.router.navigate(['/tabs/credentials']);
        void this.showResultAlert(
          'vc-selector.ok-header',
          this.translate.instant('vc-selector.sent-message', { verifier: this.clientName || this.responseDomain }),
        );
      } catch (err) {
        this.handleError(err);
      } finally {
        this.loader.removeLoadingProcess();
      }
    }
  }

  private async handleError(err: unknown) {
    this.logger.error('[VC-selector] Presentation failed', err instanceof Error ? err.name : typeof err);
    void this.router.navigate(['/tabs/credentials']);
    void this.showResultAlert('vc-selector.bad-request-error-message', this.translate.instant('vc-selector.send-failed-message'));
  }

  private async showResultAlert(headerKey: string, message: string): Promise<void> {
    const alert = await this.alertController.create({
      header: this.translate.instant(headerKey),
      message,
      buttons: [{ text: this.translate.instant('vc-selector.close'), role: 'cancel' }],
    });
    await alert.present();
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
