import { Component, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AlertController, IonicModule } from '@ionic/angular';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { VCReply } from 'src/app/core/models/verifiable-credential-reply';
import { EmployeeCredentialSubject, VerifiableCredential } from 'src/app/core/models/verifiable-credential';
import dayjs from 'dayjs';
import { VerifiableCredentialSubjectDataNormalizer } from 'src/app/core/models/verifiable-credential-subject-data-normalizer';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { getExtendedCredentialType, isValidCredentialType } from 'src/app/shared/helpers/get-credential-type.helpers';
import { Oid4vpEngineService } from 'src/app/core/protocol/oid4vp/oid4vp.engine.service';
import { VerifierRedirect } from 'src/app/core/protocol/oid4vp/verifier-redirect.util';
import { TabBarVisibilityService } from 'src/app/core/services/tab-bar-visibility.service';
import { BrowserNavigationService } from 'src/app/core/services/browser-navigation.service';
import { SingleInstanceService } from 'src/app/core/services/single-instance.service';
import { PresentationDoneComponent } from '../presentation-done/presentation-done.component';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import {UserPreferencesService} from "../../shared/services/user-preferences.service";
import { passkeyPlatform } from 'src/app/core/utils/device-proposal';

interface TextPart {
  text: string;
  shield: boolean;
}

const PRESENTATION_HOLD = 'presentation';

/**
 * The presentation screen is a request, not a list: the bottom tab bar is hidden while it is shown,
 * and the page shows only who asks. The consent is one alert, opened at once over it:
 * one valid credential is confirmed as it is; several are offered as radio options in the same alert,
 * each with a line that tells them apart (holder and issuance date). Cancelling leaves the request.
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
        PresentationDoneComponent,
    ]
})
export class VcSelectorPage implements OnDestroy {
  public credList: VerifiableCredential[] = [];
  /** Display name of each credential in `credList` (same order); empty until resolved. */
  public readonly credLabels = signal<string[]>([]);
  /** Radio label of each credential in `credList`: name, holder and issuance date. */
  private credOptions: string[] = [];
  /** Index in `credList` of the credential in the confirmation alert; null while choosing. */
  public readonly selectedIndex = signal<number | null>(null);
  /** The share was started: ignores a second press while the presentation is built and sent. */
  public readonly sharing = signal(false);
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


  private readonly loader = inject(LoaderService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastService = inject(ToastServiceHandler);
  private readonly translate = inject(TranslateService);
  private readonly oid4vpEngineService = inject(Oid4vpEngineService);
  private readonly tabBar = inject(TabBarVisibilityService);
  private readonly userPrefs = inject(UserPreferencesService);
  private readonly browserNavigation = inject(BrowserNavigationService);
  private readonly displayService = inject(CredentialDisplayService);
  private readonly alertController = inject(AlertController);
  private readonly singleInstance = inject(SingleInstanceService);
  /** The confirmation alert while it is open: closed with the page, so it never outlives the request. */
  private confirmAlert?: HTMLIonAlertElement;
  private destroyed = false;
  private request = 0;

  public constructor() {
      this.tabBar.hide();
      this.route.queryParams.pipe(takeUntilDestroyed()).subscribe((params) => {
        this.startRequest();
        this.getExecutionParamsFromQueryParams(params);
        this.formatCredList();
        this.loadLabels();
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
    if (this.done()) return;
    this.tabBar.hide();
    this.singleInstance.holdLeadership(PRESENTATION_HOLD);
  }

  public ionViewWillLeave(): void {
    this.tabBar.show();
    this.singleInstance.releaseLeadership(PRESENTATION_HOLD);
  }

  public ngOnDestroy(): void {
    this.destroyed = true;
    void this.confirmAlert?.dismiss(undefined, 'page-left');
    this.tabBar.show();
    this.singleInstance.releaseLeadership(PRESENTATION_HOLD);
  }

  public goBack(): void {
    this.router.navigate(['/tabs/credentials']);
  }

  private startRequest(): void {
    this.request++;
    this.done.set(false);
    this.sharing.set(false);
    this.selectedIndex.set(null);
    this.tabBar.hide();
    this.singleInstance.holdLeadership(PRESENTATION_HOLD);
    const open = this.confirmAlert;
    this.confirmAlert = undefined;
    void open?.dismiss(undefined, 'replaced');
  }

  public async cancel(): Promise<void> {
    if (this.sharing()) return;
    const request = this.request;
    this.sharing.set(true);
    const { redirectUri, state } = this._VCReply;
    this.loader.addLoadingProcess();
    let verifierRedirect: VerifierRedirect = { kind: 'none' };
    try {
      if (redirectUri && state) {
        verifierRedirect = await this.oid4vpEngineService.declineAuthorizationRequest(redirectUri, state);
      }
    } finally {
      this.loader.removeLoadingProcess();
    }
    if (this.destroyed || request !== this.request) return;
    if (verifierRedirect.kind === 'follow') {
      this.browserNavigation.follow(verifierRedirect.url);
      return;
    }
    if (verifierRedirect.kind === 'refused') {
      this.toastService.showErrorAlertByTranslateLabel('errors.verifier-decline-redirect-refused').subscribe();
    }
    this.sharing.set(false);
    this.goBack();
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

  /** Resolves the names of every credential, then opens the consent alert at once. */
  private loadLabels(): void {
    const list = this.credList;
    this.selectedIndex.set(null);
    this.credLabels.set([]);
    void Promise.all(list.map((cred) => this.credentialLabel(cred))).then(async (labels) => {
      const options = await Promise.all(list.map((cred, i) => this.optionLabel(cred, labels[i])));
      if (list !== this.credList) return; // a newer list replaced this one
      this.credOptions = options;
      this.credLabels.set(labels);
      if (list.length > 0) void this.ask();
    });
  }

  /** "DoctorID · Pablo García · del 21/11/2026": what tells two credentials of the same type apart. */
  private async optionLabel(cred: VerifiableCredential, name: string): Promise<string> {
    const holder = await this.holderName(cred);
    const issued = cred.validFrom && dayjs(cred.validFrom).isValid()
      ? this.translate.instant('vc-selector.issued-on', { date: dayjs(cred.validFrom).format('DD/MM/YYYY') })
      : '';
    return [name, holder, issued].filter(Boolean).join(' · ');
  }

  /** Same holder name as the card preview: the mandatee, or the first two card fields. */
  private async holderName(cred: VerifiableCredential): Promise<string> {
    const mandatee = (cred.credentialSubject as Partial<EmployeeCredentialSubject>)?.mandate?.mandatee;
    const fullName = [mandatee?.firstName, mandatee?.lastName].filter(Boolean).join(' ');
    if (fullName) return fullName;
    try {
      const fields = await this.displayService.getCardFields(cred);
      return fields.slice(0, 2).map((f) => f.value).filter(Boolean).join(' ');
    } catch {
      return '';
    }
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

  /** What the screen shows behind the alert: the empty state, or the request for one or several credentials. */
  public get view(): 'empty' | 'loading' | 'request' {
    if (this.credList.length === 0) return 'empty';
    if (this.credLabels().length !== this.credList.length) return 'loading';
    return 'request';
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

  /**
   * The confirmation says before the click that the passkey will be asked to sign: the system window
   * that follows only says "Sign in", so the holder learns its purpose here.
   */
  private confirmMessage(several: boolean, credential: string): string | undefined {
    const passkey = this.oid4vpEngineService.asksForPasskey;
    const unlock = this.translate.instant(`passkey-unlock.${passkeyPlatform()}`);
    if (several) {
      return passkey ? this.translate.instant('vc-selector.choose-message-passkey', { unlock }) : undefined;
    }
    return this.translate.instant(passkey ? 'vc-selector.share-message-passkey' : 'vc-selector.share-message',
      { credential, verifier: this.verifierLabel, unlock });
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
    const key = this.hasSeveral ? 'vc-selector.request-title-many' : 'vc-selector.request-title-one';
    return this.shieldedParts(key, this.clientName || this.translate.instant('vc-selector.request-title-fallback'), this.credLabels()[0] ?? '');
  }

  private shieldedParts(key: string, verifierText: string, credentialText: string): TextPart[] {
    // Private-use markers: they are not control characters and never appear in translated text.
    const verifier = '\uE000V\uE000';
    const credential = '\uE000C\uE000';
    const raw: string = this.translate.instant(key, { verifier, credential }) ?? '';
    const names: Record<string, string> = { [verifier]: verifierText, [credential]: credentialText };
    return raw
      .split(/(\uE000[VC]\uE000)/)
      .filter((part) => part !== '')
      .map((part) => (part in names ? { text: names[part], shield: true } : { text: part, shield: false }));
  }

  /**
   * The consent alert. One credential: "¿Compartir tu X?". Several: "¿Qué acreditación compartes con Y?"
   * with one radio option each, the first (the most recent) checked. "Compartir con Y" shares the
   * checked one; "Cancelar" leaves the request. It cannot be closed by tapping outside.
   */
  public async ask(): Promise<void> {
    if (this.sharing() || this.confirmAlert || this.destroyed) return;
    const request = this.request;
    const several = this.hasSeveral;
    const credential = this.credLabels()[0] ?? '';
    const alert = await this.alertController.create({
      header: several
        ? this.translate.instant('vc-selector.choose-title', { verifier: this.verifierLabel })
        : this.translate.instant('vc-selector.share-title', { credential }),
      message: this.confirmMessage(several, credential),
      inputs: several
        ? this.credOptions.map((label, i) => ({ type: 'radio' as const, label, value: i, checked: i === 0 }))
        : undefined,
      backdropDismiss: false,
      buttons: [
        { text: this.translate.instant('vc-selector.cancel'), role: 'cancel' },
        { text: this.shareButtonLabel, role: 'confirm' },
      ],
    });
    if (this.destroyed || request !== this.request || this.confirmAlert) return;
    this.confirmAlert = alert;
    await alert.present();
    const { role, data } = await alert.onDidDismiss();
    if (this.confirmAlert === alert) this.confirmAlert = undefined;
    if (this.destroyed || request !== this.request) return;
    if (role !== 'confirm') {
      await this.cancel();
      return;
    }
    const chosen = several ? Number(data?.values ?? 0) : 0;
    this.selectedIndex.set(Number.isInteger(chosen) && chosen >= 0 && chosen < this.credList.length ? chosen : 0);
    await this.share();
  }



  /** Builds and sends the presentation of the confirmed credential; ignores a second call while it runs. */
  public async share(): Promise<void> {
    const cred = this.selectedCred;
    if (!cred || this.sharing()) return;
    const request = this.request;
    this.sharing.set(true);
    this._VCReply.selectedVcList = [cred];
    this.loader.addLoadingProcess();
    try {
      const { redirectUri } = await this.oid4vpEngineService.buildVerifiablePresentationWithSelectedVCs({ ...this._VCReply });

      if (request !== this.request) return;
      if (redirectUri) {
        // Same-device: OpenID4VP 1.0 §8.2 — the whole tab goes to the Verifier's page.
        // `sharing` stays true: the page is being left and must not send twice.
        this.browserNavigation.follow(redirectUri);
      } else {
        this.tabBar.show();
        this.done.set(true);
        this.singleInstance.releaseLeadership(PRESENTATION_HOLD);
      }
    } catch (err) {
      if (request !== this.request) return;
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

}
