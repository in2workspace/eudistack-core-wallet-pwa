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
import { CredentialDecisionService } from 'src/app/core/services/credential-decision.service';
import { BrowserNavigationService } from 'src/app/core/services/browser-navigation.service';
import { PresentationDoneComponent } from '../presentation-done/presentation-done.component';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import {UserPreferencesService} from "../../shared/services/user-preferences.service";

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
        PresentationDoneComponent,
    ]
})
export class VcSelectorPage {
  public isClick: boolean[] = [];
  public selCredList: VerifiableCredential[] = [];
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
  private scrollEl?: HTMLElement;

  private readonly alertController = inject(AlertController);
  private readonly loader = inject(LoaderService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastServiceHandler);
  private readonly translate = inject(TranslateService);
  private readonly oid4vpEngineService = inject(Oid4vpEngineService);
  private readonly credentialDecisionService = inject(CredentialDecisionService);
  private readonly userPrefs = inject(UserPreferencesService);
  private readonly injector = inject(Injector);
  private readonly browserNavigation = inject(BrowserNavigationService);
  private readonly displayService = inject(CredentialDisplayService);

  public constructor() {
      this.route.queryParams.pipe(takeUntilDestroyed()).subscribe((params) => {
        this.getExecutionParamsFromQueryParams(params);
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

  public resetIsClickList(){
    this.isClick = this.credList.map(() => false);
  }

  public isClicked(index: number) {
    return this.isClick[index];
  }

  public selectCred(cred: VerifiableCredential, index: number) {
    this.selCredList.push(cred);
    this.isClick[index] = !this.isClick[index];
  }

  public async sendCred(cred: VerifiableCredential) {

    let credentialName = '';
    try {
      credentialName = await this.displayService.getDisplayName(cred);
    } catch {
      credentialName = '';
    }
    const credentialLabel = credentialName || this.translate.instant('vc-selector.credential-fallback');
    const verifier = this.verifierName;
    const alert = await this.alertController.create({
      header: this.translate.instant('vc-selector.share-title', { credential: credentialLabel }),
      message: this.translate.instant('vc-selector.share-message', {
        credential: credentialLabel,
        verifier: verifier || this.translate.instant('vc-selector.verifier-fallback'),
      }),
      buttons: [
        {
          text: this.translate.instant('confirmation.cancel'),
          role: 'cancel',
        },
        {
          text: verifier
            ? this.translate.instant('vc-selector.share-button', { verifier })
            : this.translate.instant('vc-selector.share-button-fallback'),
          role: 'ok',
        },
      ],
    });

    await alert.present();
    const result = await alert.onDidDismiss();
    console.log(result);

    if (result.role === 'ok') {
      this.selCredList.push(cred);
      this._VCReply.selectedVcList = this.selCredList;
      this.loader.addLoadingProcess();
      try {
        const { redirectUri } = await this.oid4vpEngineService.buildVerifiablePresentationWithSelectedVCs(this._VCReply);

        if (redirectUri) {
          // Same-device: OpenID4VP 1.0 §8.2 — the whole tab goes to the Verifier's page.
          this.browserNavigation.follow(redirectUri);
        } else {
          this.done.set(true);
        }
      } catch (err) {
        this.handleError(err);
      } finally {
        this.loader.removeLoadingProcess();
        this.selCredList = [];
      }
    }
  }

  private async handleError(err: any) {
    console.error(err);
    void this.router.navigate(['/tabs/credentials']);
    this.selCredList = [];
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
