import { ChangeDetectorRef, Component, computed, DestroyRef, effect, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule, ViewWillEnter } from '@ionic/angular';
import { StorageService } from 'src/app/shared/services/storage.service';
import { WalletService } from 'src/app/core/services/wallet.service';
import { AuthService } from 'src/app/core/services/auth.service';
import { VcViewComponent } from '../../shared/components/vc-view/vc-view.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LifeCycleStatus, VerifiableCredential } from 'src/app/core/models/verifiable-credential';
import { CameraLogsService } from 'src/app/shared/services/camera-logs.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { ToastServiceHandler } from 'src/app/shared/services/toast.service';
import { catchError, EMPTY, filter, finalize, forkJoin, from, fromEvent, map, Observable, of, Subscription, switchMap, take, tap } from 'rxjs';
import { ExtendedHttpErrorResponse } from 'src/app/core/models/errors';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { Oid4vciEngineService } from 'src/app/core/protocol/oid4vci/oid4vci.engine.service';
import { AuthorizationRequestService, InvalidQrError } from 'src/app/core/protocol/oid4vp/authorization-request.service';
import { CredentialCacheService } from 'src/app/shared/services/credential-cache.service';
import { CredentialPreviewBuilderService } from 'src/app/core/services/credential-preview-builder.service';
import { CredentialDecisionService, DecisionResult } from 'src/app/core/services/credential-decision.service';
import { DECISION_WINDOW_MS } from 'src/app/core/constants/credential-offer.constants';
import { CredentialDuplicateService } from 'src/app/core/services/credential-duplicate.service';
import { SingleInstanceService } from 'src/app/core/services/single-instance.service';
import { CredentialPreview } from 'src/app/core/models/credential-preview';
import { IssuerNotificationService, NOTIFICATION_EVENT } from 'src/app/core/services/issuer-notification.service';
import { FinalizeIssuancePayload } from 'src/app/core/models/FinalizeIssuancePayload';
import { SkeletonComponent } from 'src/app/shared/components/skeleton/skeleton.component';
import { IssuerMetadataCacheService } from 'src/app/core/services/issuer-metadata-cache.service';
import { ActivityService } from 'src/app/core/services/activity.service';
import { UserPreferencesService } from 'src/app/shared/services/user-preferences.service';
import { HapticService } from 'src/app/shared/services/haptic.service';
import { PwaInstallService } from 'src/app/shared/services/pwa-install.service';
import { CredentialDisplayService } from 'src/app/core/services/credential-display.service';
import { CredentialStatusCheckService } from 'src/app/core/services/credential-status-check.service';
import { ServerSessionDataService } from 'src/app/core/services/server-session-data.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import {
  CredentialFilters, credentialTypeLabel, distinctIssuers, distinctTypes, FILTERABLE_STATUSES, filterCredentials, hasActiveFilters,
  NO_FILTERS
} from 'src/app/core/utils/credential-filter.util';
import { SupportLinkPipe } from 'src/app/shared/pipes/support-link.pipe';
import { FilterOption, FilterSelectComponent } from 'src/app/shared/components/filter-select/filter-select.component';

const OFFER_HOLD = 'credential-offer';

@Component({
    selector: 'app-credentials',
    templateUrl: './credentials.page.html',
    styleUrls: ['./credentials.page.scss'],
    providers: [StorageService],
    imports: [
        IonicModule,
        CommonModule,
        VcViewComponent,
        TranslateModule,
        SkeletonComponent,
        SupportLinkPipe,
        FilterSelectComponent
    ]
})

// eslint-disable-next-line @angular-eslint/component-class-suffix
export class CredentialsPage implements OnInit, ViewWillEnter {
  public credentialOfferUri = '';
  public bannerDismissed = false;
  /** An offer whose panel the holder closed without deciding; it can be reopened until its deadline. */
  public readonly pendingOffer = signal<{ flowResult: FinalizeIssuancePayload; preview: CredentialPreview; deadline: number } | null>(null);
  private pendingOfferTimer: ReturnType<typeof setTimeout> | undefined;
  readonly prefs = inject(UserPreferencesService);
  public selectedCredentialId: string | null = null;
  /** EUD-15 design §2.2: no new attestation while the session is not bound to its device (retried meanwhile). */
  public readonly scanDisabled = computed(() => this.authService?.deviceUnavailable() ?? false);

  private readonly authorizationRequestService = inject(AuthorizationRequestService);
  private readonly cameraLogsService = inject(CameraLogsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly credentialCacheService = inject(CredentialCacheService);
  private readonly credentialDecisionService = inject(CredentialDecisionService);
  private readonly credentialDuplicates = inject(CredentialDuplicateService);
  private readonly credentialPreviewBuilder = inject(CredentialPreviewBuilderService);
  private readonly destroyRef = inject(DestroyRef);
  private pendingFlowStart?: Subscription;
  private readonly issuerMetadataCache = inject(IssuerMetadataCacheService);
  private readonly issuerNotificationService = inject(IssuerNotificationService);
  private readonly loader = inject(LoaderService);
  private readonly oid4vciEngineService = inject(Oid4vciEngineService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toastServiceHandler = inject(ToastServiceHandler);
  private readonly walletService = inject(WalletService);
  private readonly activityService = inject(ActivityService);
  private readonly hapticService = inject(HapticService);
  private readonly statusCheck = inject(CredentialStatusCheckService);
  private readonly serverSessionData = inject(ServerSessionDataService);
  private readonly discovery = inject(WalletDiscoveryService);
  private readonly displayService = inject(CredentialDisplayService);
  private readonly translate = inject(TranslateService);
  private readonly pwaInstallService = inject(PwaInstallService);
  private readonly authService = inject(AuthService, { optional: true });

  public readonly canInstall$ = this.pwaInstallService.installable$;

  private authorizationRequest = '';

  /** Reactive credential list + load status, owned by CredentialCacheService. */
  public readonly credList = this.credentialCacheService.credentials;
  public readonly loadStatus = this.credentialCacheService.status;
  public readonly lastSyncAt = this.credentialCacheService.lastSyncAt;
  public readonly syncing = this.credentialCacheService.syncing;
  public readonly syncError = this.credentialCacheService.syncError;

  public readonly filters = signal<CredentialFilters>(NO_FILTERS);
  /** The names the cards show for each type (the issuer's display name), by credential id. */
  private readonly typeNames = signal<ReadonlyMap<string, string>>(new Map());
  private typeNamesRequest = 0;
  private readonly typeLabelOf = (cred: VerifiableCredential): string =>
    this.typeNames().get(cred.id) ?? credentialTypeLabel(cred);
  public readonly filteredList = computed(() => filterCredentials(this.credList(), this.filters(), this.typeLabelOf));
  public readonly typeOptions = computed(() => distinctTypes(this.credList(), this.typeLabelOf));
  public readonly issuerOptions = computed(() => distinctIssuers(this.credList()));
  public readonly typeFilterOptions = computed<FilterOption[]>(() => this.typeOptions().map(value => ({ value, label: value })));
  public readonly issuerFilterOptions = computed<FilterOption[]>(() => this.issuerOptions().map(value => ({ value, label: value })));
  public readonly statusFilterOptions: FilterOption[] = FILTERABLE_STATUSES.map(status => ({
    value: status,
    label: `vc-view.lifecycle-${status.toLowerCase()}`,
    translate: true,
  }));
  public readonly filtersActive = computed(() => hasActiveFilters(this.filters()));
  private readonly typeNamesLoader = effect(() => {
    void this.loadTypeNames(this.credList());
  });
  private readonly singleInstance = inject(SingleInstanceService);
  private decisionsOpen = 0;
  /** True once ngOnInit has run; distinguishes first mount from later (cached-page) navigations. */
  private initialized = false;

  public constructor(){
    this.destroyRef.onDestroy(() => {
      this.dropPending('Offer left without a decision');
      this.singleInstance.releaseLeadership(OFFER_HOLD);
    });
    //todo move to ngOnInit to avoid using credentialOfferUri
    this.route.queryParams
      .pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.credentialOfferUri = params['credentialOfferUri'] || params['credential_offer_uri'];
        this.authorizationRequest = params['authorizationRequest'] ?? '';
        this.selectedCredentialId = params['id'] ?? null;
        this.cdr.detectChanges();

        // IonicRouteStrategy caches pages — ngOnInit won't re-run when the leader tab
        // receives a NAVIGATE / deep-link replay and lands here with new protocol params.
        // Once initialized, trigger the flow directly. Both flows self-load credentials,
        // so no readiness guard is needed.
        if (this.initialized) {
          this.runPendingProtocolFlow();
        }
      });
  }

  public async installApp(): Promise<void> {
    await this.pwaInstallService.promptInstall();
  }

  public dismissInstallBanner(): void {
    this.bannerDismissed = true;
  }

  public startScan(): void {
    if (this.scanDisabled()) return;
    void this.hapticService.impact();
    this.router.navigate(['/tabs/scan'])
      .catch(() => this.toastServiceHandler.showErrorAlertByTranslateLabel('errors.navigation').subscribe());
  }

  public ngOnInit(): void {
    this.initialized = true;
    // Protocol flows self-load the credential list (VP gates on refreshCredentials()).
    // A plain visit relies on ionViewWillEnter to populate the reactive store.
    this.runPendingProtocolFlow();
  }

  public ionViewWillEnter(): void {
    // When a protocol flow (VP / credential offer) is pending, that flow owns the
    // credential load (verifiablePresentationFlow gates on refreshCredentials) and
    // then navigates away. Refreshing here too would be a redundant, overlapping
    // IndexedDB read and could flicker the skeleton on an empty wallet.
    // While the session's attestations are loading, or when they could not be loaded, the local copy is
    // empty or belongs to nobody: reading it would hide the loading and the error states.
    const sessionDataPending = this.syncing() || this.syncError() === 'initial';
    if (!this.authorizationRequest && !this.credentialOfferUri && !sessionDataPending) {
      this.refreshForDisplay();
    }
    this.cdr.detectChanges();
  }

  /**
   * Starting the flow in a hidden tab would redeem the one-shot credential offer and raise the
   * passkey prompt where the user cannot see it; a cancelled prompt then loses the offer for good.
   * So the flow waits until this tab is the one being looked at.
   */
  private runPendingProtocolFlow(): void {
    this.pendingFlowStart?.unsubscribe();
    this.pendingFlowStart = this.whenTabVisible()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.startPendingProtocolFlow());
  }

  private whenTabVisible(): Observable<void> {
    if (document.visibilityState === 'visible') {
      return of(undefined);
    }
    return fromEvent(document, 'visibilitychange').pipe(
      filter(() => document.visibilityState === 'visible'),
      take(1),
      map(() => undefined)
    );
  }

  private startPendingProtocolFlow(): void {
    if (this.credentialOfferUri) {
      this.sameDeviceVcActivationFlow(this.credentialOfferUri);
    } else if (this.authorizationRequest) {
      console.info('Processing authorization request via same-device flow.');
      this.verifiablePresentationFlow(this.authorizationRequest);
    }
  }

  /** Reloads the reactive store for display; the skeleton is driven by loadStatus(). */
  private refreshForDisplay(): void {
    this.walletService.refreshCredentials()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.statusCheck.reapplyKnownRevocations();
        void this.statusCheck.checkAll();
      });
  }

  public ionViewDidEnter(): void {
    this.requestPendingSignatures();
  }


  public onPrivacyModeChange(event: CustomEvent<{ value?: string | number }>): void {
    const shouldBlur = event.detail.value === 'hide';
    if (this.prefs.privacyBlur() !== shouldBlur) {
      this.prefs.togglePrivacyBlur();
    }
  }

  public onCredentialStatusChanged(event: { id: string; status: LifeCycleStatus }): void {
    this.credentialCacheService.patchStatus(event.id, event.status);
    if (event.status === 'REVOKED') {
      this.statusCheck.rememberRevocation(event.id);
    }
  }

  public vcDelete(cred: VerifiableCredential): void {
    this.loader.addLoadingProcess();
    this.walletService.deleteVC(cred.id)
    .pipe(
      tap(() => {
        const credName = cred.name ?? cred.type?.[0] ?? 'Unknown';
        const issuer = cred.issuer?.organization ?? cred.issuer?.id ?? '';
        this.activityService.log('deleted', credName, issuer);
        this.toastServiceHandler.showToast('vc-view.delete-success');
      }),
      switchMap(() => this.walletService.refreshCredentials()),
      catchError((err: unknown) => {
        // The service did not delete it, so it stays in the local copy as well.
        console.error('Failed to delete the credential', err);
        this.toastServiceHandler.showErrorAlertByTranslateLabel('errors.delete-credential')
          .pipe(take(1), takeUntilDestroyed(this.destroyRef))
          .subscribe();
        return EMPTY;
      }),
      finalize(() => this.loader.removeLoadingProcess()),
      takeUntilDestroyed(this.destroyRef)
    )
    .subscribe();
  }


  public handleRefresh(event: { target: { complete: () => void } }): Promise<void> {
    return this.syncNow().finally(() => event.target.complete());
  }

  /**
   * Synchronizes with the Wallet Unit Service and checks the status again. The list stays usable meanwhile.
   * Without a server (browser mode) there is nothing to synchronize, so it only reloads the local copy.
   */
  public async syncNow(): Promise<void> {
    if (this.discovery.mode() !== 'server') {
      this.refreshForDisplay();
      return;
    }
    await this.serverSessionData.refresh();
  }

  /** Time of the last synchronization, in the 12 or 24 hour format of the language of the app. */
  public formatSyncTime(date: Date | null): string {
    return date
      ? date.toLocaleTimeString(this.translate.currentLang || undefined, { hour: '2-digit', minute: '2-digit' })
      : '';
  }

  public pendingUntil(deadline: number): string {
    return this.formatSyncTime(new Date(deadline));
  }

  private async loadTypeNames(credentials: VerifiableCredential[]): Promise<void> {
    const request = ++this.typeNamesRequest;
    const names = new Map<string, string>();
    await Promise.all(credentials.map(async (cred) => {
      try {
        const name = await this.displayService.getDisplayName(cred);
        if (name) {
          names.set(cred.id, name);
        }
      } catch {
        // Without the issuer metadata the card falls back to the raw type, and so does the filter.
      }
    }));
    if (request === this.typeNamesRequest) {
      this.typeNames.set(names);
    }
  }

  public setFilter(key: 'type' | 'issuer', value: string | null | undefined): void {
    this.filters.update(current => ({ ...current, [key]: value ?? '' }));
  }

  /** Only the statuses of the product are accepted; anything else means no status filter. */
  public setStatusFilter(value: string | null | undefined): void {
    const status = FILTERABLE_STATUSES.find(candidate => candidate === value) ?? '';
    this.filters.update(current => ({ ...current, status }));
  }

  public clearFilters(): void {
    this.filters.set(NO_FILTERS);
  }

  private sameDeviceVcActivationFlow(credentialOfferUri: string): void {
    console.info('Requesting Credential Offer via same-device flow.')
    this.credentialActivationFlow(credentialOfferUri);
  }

  private credentialActivationFlow(credentialOfferUri: string): void{
    from(this.oid4vciEngineService.performOid4vciFlow(credentialOfferUri))
      .pipe(
        // The engine (LoaderHandledFlowService) has already shown the specific
        // alert for its own failures (e.g. offer expired) — or none on user
        // cancel. A second, generic "failed QR" alert here would bury it.
        catchError((err: ExtendedHttpErrorResponse | Error) => {
          this.handleContentExecutionError(err, false);
          return EMPTY;
        }),
        switchMap((flowResult: FinalizeIssuancePayload) => {
          // Deferred credentials (202): save to backend without user decision
          if (flowResult.credentialResponseWithStatus.statusCode === 202) {
            return this.walletService.finalizeCredentialIssuance(flowResult)
              .pipe(switchMap(() => this.handleActivationSuccess()));
          }

          // Normal flow (200): a copy the wallet already holds is not offered; otherwise show preview and ask user
          return this.credentialDuplicates.isDuplicate(flowResult).pipe(
            switchMap((duplicate) => duplicate
              ? this.handleDuplicate(flowResult)
              : this.previewAndDecide(flowResult))
          );
        }),

        catchError((err: ExtendedHttpErrorResponse) => {
          console.error(err);
          this.handleContentExecutionError(err);
          return of(null);
        }),

        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  private previewAndDecide(flowResult: FinalizeIssuancePayload): Observable<boolean | null> {
    const configId = flowResult.credentialConfigurationId;
    const config = flowResult.issuerMetadata.credential_configurations_supported?.[configId];
    const preview = this.credentialPreviewBuilder.buildPreview(
      flowResult.credentialResponseWithStatus.credentialResponse,
      config?.credential_metadata,
      flowResult.format
    );
    return this.decide(flowResult, preview, Date.now() + DECISION_WINDOW_MS);
  }

  /** The holder already has this copy: it is not saved, and the issuer learns it was deleted (OID4VCI 1.0 §11.1). */
  private handleDuplicate(flowResult: FinalizeIssuancePayload): Observable<boolean> {
    return from(this.credentialDecisionService.showDuplicateNotice()).pipe(
      tap(() => this.notifyIssuer(flowResult, NOTIFICATION_EVENT.CREDENTIAL_DELETED, 'Duplicate credential')),
      switchMap(() => from(this.router.navigate(['/tabs/credentials'])))
    );
  }

  private decide(flowResult: FinalizeIssuancePayload, preview: CredentialPreview, deadline: number): Observable<boolean | null> {
    return from(this.openDecision(preview, deadline)).pipe(
      switchMap((decision: DecisionResult) => {
        if (decision === 'DEFERRED') {
          this.keepPending(flowResult, preview, deadline);
          return of(null);
        }
        if (this.pendingOffer()?.flowResult === flowResult) this.clearPending();
        if (decision === 'ACCEPTED') {
          return this.handleCredentialAccepted(flowResult);
        }
        return this.handleCredentialRejected(flowResult, decision);
      })
    );
  }

  private openDecision(preview: CredentialPreview, deadline: number): Promise<DecisionResult> {
    this.decisionsOpen++;
    this.syncOfferHold();
    return this.credentialDecisionService.showDecisionDialog(preview, deadline)
      .finally(() => {
        this.decisionsOpen--;
        this.syncOfferHold();
      });
  }

  private syncOfferHold(): void {
    if (this.pendingOffer() !== null || this.decisionsOpen > 0) {
      this.singleInstance.holdLeadership(OFFER_HOLD);
    } else {
      this.singleInstance.releaseLeadership(OFFER_HOLD);
    }
  }

  /** Reopens the panel of the offer the holder closed. */
  public reviewPendingOffer(): void {
    const pending = this.pendingOffer();
    if (!pending) return;
    this.decide(pending.flowResult, pending.preview, pending.deadline)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  private keepPending(flowResult: FinalizeIssuancePayload, preview: CredentialPreview, deadline: number): void {
    this.dropPending('Replaced by a newer offer', flowResult);
    this.pendingOffer.set({ flowResult, preview, deadline });
    this.syncOfferHold();
    // Not decided by the deadline: the same outcome as a timeout in the panel.
    this.pendingOfferTimer = setTimeout(() => {
      const pending = this.pendingOffer();
      this.clearPending();
      if (pending) this.handleCredentialRejected(pending.flowResult, 'TIMEOUT').subscribe();
    }, Math.max(0, deadline - Date.now()));
  }

  private clearPending(): void {
    if (this.pendingOfferTimer != null) clearTimeout(this.pendingOfferTimer);
    this.pendingOfferTimer = undefined;
    this.pendingOffer.set(null);
    this.syncOfferHold();
  }

  private dropPending(description: string, keep?: FinalizeIssuancePayload): void {
    const pending = this.pendingOffer();
    this.clearPending();
    if (pending && pending.flowResult !== keep) {
      this.notifyIssuer(pending.flowResult, NOTIFICATION_EVENT.CREDENTIAL_FAILURE, description);
    }
  }

  private handleCredentialAccepted(flowResult: FinalizeIssuancePayload): Observable<boolean> {
    return this.walletService.finalizeCredentialIssuance(flowResult).pipe(
      tap(() => this.notifyIssuer(flowResult, NOTIFICATION_EVENT.CREDENTIAL_ACCEPTED, 'Credential accepted by user')),
      tap(() => this.credentialDecisionService.showTempMessage('home.ok-msg')),
      tap(() => this.registerIssuerMetadata(flowResult)),
      tap(() => {
        const configId = flowResult.credentialConfigurationId;
        const config = flowResult.issuerMetadata.credential_configurations_supported?.[configId];
        const credName = config?.credential_metadata?.display?.[0]?.name ?? configId ?? 'Unknown';
        const issuer = flowResult.issuerMetadata.credentialIssuer ?? '';
        this.activityService.log('issued', credName, issuer);
      }),
      switchMap(() => this.handleActivationSuccess())
    );
  }

  private registerIssuerMetadata(flowResult: FinalizeIssuancePayload): void {
    const issuerUrl = flowResult.issuerMetadata.credentialIssuer;
    const configId = flowResult.credentialConfigurationId;
    if (!issuerUrl || !configId) return;

    // Registration is fire-and-forget; credential ID will be mapped when refreshCredentials() runs
    // We use a placeholder since we don't have the backend-assigned ID yet
    // The actual mapping will happen when the credential list is reloaded
    this.issuerMetadataCache.registerIssuance(
      `pending-${Date.now()}`, issuerUrl, configId, flowResult.issuerMetadata
    ).catch(console.warn);
  }

  private handleCredentialRejected(flowResult: FinalizeIssuancePayload, decision: string): Observable<boolean> {
    const event = decision === 'REJECTED'
      ? NOTIFICATION_EVENT.CREDENTIAL_DELETED
      : NOTIFICATION_EVENT.CREDENTIAL_FAILURE;
    const description = decision === 'REJECTED'
      ? 'User rejected credential'
      : 'Timeout waiting for user decision';

    this.notifyIssuer(flowResult, event, description);
    this.credentialDecisionService.showTempMessage('home.rejected-msg', 'error');
    return from(this.router.navigate(['/tabs/credentials']));
  }

  private notifyIssuer(flowResult: FinalizeIssuancePayload, event: string, description: string): void {
    const notificationId = flowResult.credentialResponseWithStatus.credentialResponse.notification_id;
    const notificationEndpoint = flowResult.issuerMetadata.notification_endpoint;
    const accessToken = flowResult.tokenResponse.access_token;

    if (notificationId && notificationEndpoint && accessToken) {
      this.issuerNotificationService.notifyIssuer(
        notificationEndpoint, accessToken, notificationId, event as any, description
      ).pipe(
        catchError((e) => { console.error('Issuer notification failed:', e); return of(null); })
      ).subscribe();
    }
  }

  private verifiablePresentationFlow(qrCode: string): void{
    this.loader.addLoadingProcess();

    // Gate on the load operation: it completes once the store is 'loaded' or 'error',
    // so we never filter against a half-synced / stale cache. Server mode reloads
    // from the service, which returns only the session passkey's attestations.
    this.walletService.loadCredentialsForPresentation().pipe(
      switchMap(() => {
        // A load FAILURE is not an empty wallet — surface a load error, not "no credentials".
        if (this.credentialCacheService.status() === 'error') {
          return from(this.router.navigate(['/tabs/credentials'])).pipe(
            switchMap(() =>
              this.toastServiceHandler
                .showErrorAlertByTranslateLabel('errors.loading-VCs')
                .pipe(take(1))
            ),
            switchMap(() => EMPTY)
          );
        }

        return from(this.authorizationRequestService.parseAuthorizationRequestFromQr(qrCode)).pipe(
          switchMap((authRequest) => {
            // Filter credentials using DCQL query or scope fallback
            let selectableVcList: VerifiableCredential[];
            if (authRequest.dcqlQuery) {
              selectableVcList = this.credentialCacheService.findCredentialsByDcqlQuery(authRequest.dcqlQuery);
            } else if (authRequest.scope) {
              selectableVcList = this.credentialCacheService.findCredentialsByScope(authRequest.scope);
            } else {
              selectableVcList = this.credentialCacheService.getAll();
            }

            selectableVcList = selectableVcList.filter(c => c.lifeCycleStatus === 'VALID');
            if (selectableVcList.length === 0) {
              // Genuinely empty (store is loaded, no matching credentials).
              return from(this.router.navigate(['/tabs/credentials'])).pipe(
                switchMap(() =>
                  this.toastServiceHandler
                    .showErrorAlertByTranslateLabel('errors.no-credentials-available')
                    .pipe(take(1))
                ),
                switchMap(() => EMPTY)
              );
            }

            const executionResponse = {
              redirectUri: authRequest.responseUri,
              state: authRequest.state,
              nonce: authRequest.nonce,
              clientId: authRequest.clientId,
              dcqlQuery: authRequest.dcqlQuery,
              selectableVcList,
              clientMetadata: authRequest.clientMetadata,
            };

            return from(
              this.router.navigate(['/tabs/vc-selector/'], {
                queryParams: { executionResponse: JSON.stringify(executionResponse) },
              })
            );
          })
        );
      }),

      finalize(() => {
        this.loader.removeLoadingProcess();
      }),

      catchError((error: ExtendedHttpErrorResponse) => {
        this.handleContentExecutionError(error);
        return of(null);
      }),
      takeUntilDestroyed(this.destroyRef)
    )
    .subscribe();
  }


  private handleActivationSuccess(): Observable<boolean> {
    this.loader.addLoadingProcess();

    return this.walletService.refreshCredentials()
      .pipe(
        switchMap(() => from(this.router.navigate(['/tabs/credentials']))),
        tap(() => {
          this.loader.removeLoadingProcess();
        })
      )
  }

  private requestPendingSignatures(): void {
    const credentials = this.credList();
    if(credentials.length === 0){
      return;
    }
    const pendingCredentials = credentials.filter(
      (credential) => credential.lifeCycleStatus === 'ISSUED'
    );

    if (pendingCredentials.length === 0) {
      return;
    }

    console.log('Requesting signatures for pending credentials...');

    const requests = pendingCredentials.map((credential) =>
      this.walletService.requestSignature(credential.id).pipe(
        catchError((error) => {
          console.error(`Error signing credential ${credential.id}:`, error.message);
          return of({ status: 500 });
        })
      )
    );

    forkJoin(requests).subscribe({
      next: (responses: (HttpResponse<string> | { status: number })[]) => {
        const successfulResponses = responses.filter(response => response.status === 204);

        if (successfulResponses.length > 0) {
          console.log('Signed credentials:', successfulResponses.length);
          this.refreshForDisplay();
        }
      },
      error: (error: HttpErrorResponse) => {
        console.error('Unexpected error in signature requests:', error.message);
        this.toastServiceHandler.showErrorAlert('ErrorUnsigned').subscribe();
      },
    });
  }

  //todo review this (it is storing camera logs, but is used after API calls)
  /** A 422 when saving means the service did not accept the key the credential is bound to. */
  private translationKeyOf(errorResponse: ExtendedHttpErrorResponse | Error): string {
    if (errorResponse instanceof InvalidQrError) {
      return 'errors.invalid-qr';
    }
    return (errorResponse as ExtendedHttpErrorResponse)?.status === 422
      ? 'errors.credential-key-not-accepted'
      : 'errors.failed-qr-process';
  }

  private handleContentExecutionError(
    errorResponse: ExtendedHttpErrorResponse | Error,
    notifyUser = true
  ): void{
    const httpErr = (errorResponse as ExtendedHttpErrorResponse)?.error;
    const message = httpErr?.message || (errorResponse as ExtendedHttpErrorResponse)?.message || errorResponse?.message || 'No error message';
    const title = httpErr?.title || (errorResponse as ExtendedHttpErrorResponse)?.title || '(No title)';
    const path = httpErr?.path || (errorResponse as ExtendedHttpErrorResponse)?.path || '(No path)';

    const error = title + ' . ' + message + ' . ' + path;
    this.cameraLogsService.addCameraLog(new Error(error), 'httpError');

    console.error(errorResponse);

    if (notifyUser) {
      this.toastServiceHandler
        .showErrorAlertByTranslateLabel(this.translationKeyOf(errorResponse))
        .pipe(take(1))
        .subscribe();
    }

    setTimeout(()=>{
      void this.router.navigate(['/tabs/credentials'])
    }, 1000);
  }

}
