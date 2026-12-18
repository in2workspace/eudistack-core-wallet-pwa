import { inject, Injectable } from '@angular/core';
import { Storage } from '@ionic/storage-angular';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CredentialIssuerMetadata, CredentialMetadata, CredentialsConfigurationsSuppported } from '../models/dto/CredentialIssuerMetadata';

interface CachedIssuerMetadata {
  metadata: CredentialIssuerMetadata;
  fetchedAt: number;
}

interface CredentialIssuerMapping {
  issuerUrl: string;
  configId: string;
}

interface DescribedConfiguration {
  configId: string;
  config: CredentialsConfigurationsSuppported;
  metadata: CredentialMetadata;
}

const KNOWN_ISSUERS_KEY = 'known-issuers';
const ISSUER_META_PREFIX = 'issuer-meta:';
const CRED_ISSUER_PREFIX = 'cred-issuer:';
/** Legacy placeholder mappings; they never matched a credential. */
const PENDING_MAPPING_PREFIX = `${CRED_ISSUER_PREFIX}pending-`;
const STALE_TTL_MS = 24 * 60 * 60 * 1000; // 24h

/** `<type>.<format>.<version>`, e.g. `learcredential.employee.w3c.4`: the type and the version are captured. */
const VERSIONED_CONFIG_ID = /^(.+)\.[^.]+\.(\d+)$/;

/** Maps backend CredentialFormats enum names to OID4VCI protocol format strings. */
const BACKEND_TO_PROTOCOL_FORMAT: Record<string, string> = {
  'DC_SD_JWT': 'dc+sd-jwt',
  'JWT_VC': 'jwt_vc_json',
  'CWT_VC': 'cwt_vc',
};

@Injectable({ providedIn: 'root' })
export class IssuerMetadataCacheService {

  private readonly storage = inject(Storage);
  private readonly http = inject(HttpClient);
  private initPromise: Promise<void> | null = null;

  private ensureInit(): Promise<void> {
    this.initPromise ??= this.storage.create().then(() => {});
    return this.initPromise;
  }

  /**
   * Called after successful issuance to register the issuer metadata
   * and the credential-to-issuer mapping.
   */
  async registerIssuance(
    credentialId: string,
    issuerUrl: string,
    configId: string,
    metadata: CredentialIssuerMetadata
  ): Promise<void> {
    await this.registerIssuerMetadata(issuerUrl, metadata);

    // Store credential → issuer mapping
    const mapping: CredentialIssuerMapping = { issuerUrl, configId };
    await this.storage.set(`${CRED_ISSUER_PREFIX}${credentialId}`, mapping);
  }

  /** Stores the issuer metadata without a credential mapping (the display looks it up by type). */
  async registerIssuerMetadata(issuerUrl: string, metadata: CredentialIssuerMetadata): Promise<void> {
    await this.ensureInit();

    const cached: CachedIssuerMetadata = { metadata, fetchedAt: Date.now() };
    await this.storage.set(`${ISSUER_META_PREFIX}${issuerUrl}`, cached);

    const knownIssuers: string[] = (await this.storage.get(KNOWN_ISSUERS_KEY)) ?? [];
    if (!knownIssuers.includes(issuerUrl)) {
      knownIssuers.push(issuerUrl);
      await this.storage.set(KNOWN_ISSUERS_KEY, knownIssuers);
    }
  }

  /** Deletes legacy `pending-<date>` mappings. */
  async purgePendingMappings(): Promise<void> {
    await this.ensureInit();
    const keys: string[] = await this.storage.keys();
    for (const key of keys.filter(k => k.startsWith(PENDING_MAPPING_PREFIX))) {
      await this.storage.remove(key);
    }
  }

  /**
   * Gets the credential_metadata for a specific credential.
   * First tries by credential ID mapping, then falls back to searching
   * by credential type and format across all known issuers.
   */
  async findCredentialMetadata(credentialId: string, credentialTypes?: string[], credentialFormat?: string): Promise<CredentialMetadata | null> {
    await this.ensureInit();

    // Try direct mapping first
    const mapping: CredentialIssuerMapping | null = await this.storage.get(`${CRED_ISSUER_PREFIX}${credentialId}`);
    if (mapping) {
      const cached: CachedIssuerMetadata | null = await this.storage.get(`${ISSUER_META_PREFIX}${mapping.issuerUrl}`);
      if (cached) {
        const config = cached.metadata.credential_configurations_supported?.[mapping.configId];
        if (config?.credential_metadata) return config.credential_metadata;
      }
    }

    // Fallback: search by credential type and format across all known issuers
    if (credentialTypes?.length) {
      return this.findMetadataByType(credentialTypes, credentialFormat);
    }

    return null;
  }

  /**
   * Gets the display name of a credential type from cached metadata.
   */
  async findCredentialDisplayName(credentialId: string, credentialTypes?: string[], credentialFormat?: string): Promise<string | null> {
    const meta = await this.findCredentialMetadata(credentialId, credentialTypes, credentialFormat);
    return meta?.display?.[0]?.name ?? null;
  }

  /**
   * Fetches the OID4VCI metadata of `issuerUrl` and caches it locally if it
   * is not already cached. No-op if there is already an entry for that issuer.
   *
   * Used after a successful OID4VP flow to ensure the issuer of the presented
   * credential is known to the wallet, so that the display layer can resolve
   * its claims (Mandator, Mandatee, etc.) for credentials that were not
   * accepted via the standard OID4VCI flow (e.g. migrated from another
   * wallet, injected for testing, restored from backup).
   *
   * Errors are swallowed: a failure here must NOT break the OID4VP flow,
   * the worst case is the display layer falls back to the basic view.
   */
  public async fetchAndCacheIfMissing(issuerUrl: string): Promise<void> {
    await this.ensureInit();
    const existing: CachedIssuerMetadata | null = await this.storage.get(`${ISSUER_META_PREFIX}${issuerUrl}`);
    if (existing) return;

    try {
      const wellKnownUrl = `${issuerUrl}/.well-known/openid-credential-issuer`;
      const text = await firstValueFrom(this.http.get(wellKnownUrl, { responseType: 'text' }));
      const metadata: CredentialIssuerMetadata = JSON.parse(text);
      await this.storage.set(`${ISSUER_META_PREFIX}${issuerUrl}`, {
        metadata,
        fetchedAt: Date.now(),
      } as CachedIssuerMetadata);

      const knownIssuers: string[] = (await this.storage.get(KNOWN_ISSUERS_KEY)) ?? [];
      if (!knownIssuers.includes(issuerUrl)) {
        knownIssuers.push(issuerUrl);
        await this.storage.set(KNOWN_ISSUERS_KEY, knownIssuers);
      }
      console.debug('[IssuerMetadataCache] Preloaded metadata for', issuerUrl);
    } catch (e) {
      console.warn('[IssuerMetadataCache] Failed to preload metadata for', issuerUrl, e);
    }
  }

  /**
   * Refreshes metadata for all known issuers that are older than TTL.
   * Should be called on app init.
   */
  async refreshStaleMetadata(): Promise<void> {
    await this.ensureInit();
    try {
      await this.purgePendingMappings();
    } catch (e) {
      console.warn('[IssuerMetadataCache] Failed to purge pending mappings', e);
    }

    const knownIssuers: string[] = (await this.storage.get(KNOWN_ISSUERS_KEY)) ?? [];
    const now = Date.now();

    for (const issuerUrl of knownIssuers) {
      const cached: CachedIssuerMetadata | null = await this.storage.get(`${ISSUER_META_PREFIX}${issuerUrl}`);
      if (!cached || (now - cached.fetchedAt > STALE_TTL_MS)) {
        try {
          const wellKnownUrl = `${issuerUrl}/.well-known/openid-credential-issuer`;
          const text = await firstValueFrom(this.http.get(wellKnownUrl, { responseType: 'text' }));
          const metadata: CredentialIssuerMetadata = JSON.parse(text);
          await this.storage.set(`${ISSUER_META_PREFIX}${issuerUrl}`, {
            metadata,
            fetchedAt: Date.now(),
          } as CachedIssuerMetadata);
        } catch (e) {
          console.warn(`Failed to refresh issuer metadata for ${issuerUrl}:`, e);
        }
      }
    }
  }

  /**
   * Returns all known issuer URLs (for future wallet-initiated flows).
   */
  async findKnownIssuers(): Promise<{ url: string; name?: string }[]> {
    await this.ensureInit();
    const knownIssuers: string[] = (await this.storage.get(KNOWN_ISSUERS_KEY)) ?? [];
    return knownIssuers.map(url => ({ url }));
  }

  /**
   * Searches the known issuers for the configuration that describes a credential. One named exactly by
   * the credential (configuration id or `vct`) wins; otherwise the newest version of its type, which is
   * how a credential issued before the versioned types (`LEARCredentialEmployee`) is read.
   */
  private async findMetadataByType(credentialTypes: string[], credentialFormat?: string): Promise<CredentialMetadata | null> {
    // Exclude generic types that are shared across all credentials
    const specificTypes = credentialTypes.filter(t => t !== 'VerifiableCredential');
    if (specificTypes.length === 0) return null;

    // Map backend enum names to OID4VCI protocol format strings
    const protocolFormat = credentialFormat ? BACKEND_TO_PROTOCOL_FORMAT[credentialFormat] ?? credentialFormat : undefined;
    const configsByIssuer = await this.findDescribedConfigurations(protocolFormat);

    for (const configs of configsByIssuer) {
      const exact = configs.find(({ configId, config }) =>
        specificTypes.includes(configId) || (config.vct != null && specificTypes.includes(config.vct))
      );
      if (exact) return exact.metadata;
    }

    for (const configs of configsByIssuer) {
      const newest = findNewestOfType(configs, specificTypes);
      if (newest) return newest.metadata;
    }

    return null;
  }

  /** The configurations with display metadata of each known issuer, only those of `protocolFormat` when it is known. */
  private async findDescribedConfigurations(protocolFormat?: string): Promise<DescribedConfiguration[][]> {
    const knownIssuers: string[] = (await this.storage.get(KNOWN_ISSUERS_KEY)) ?? [];
    const configsByIssuer: DescribedConfiguration[][] = [];

    for (const issuerUrl of knownIssuers) {
      const cached: CachedIssuerMetadata | null = await this.storage.get(`${ISSUER_META_PREFIX}${issuerUrl}`);
      const configs: DescribedConfiguration[] = [];
      for (const [configId, config] of Object.entries(cached?.metadata?.credential_configurations_supported ?? {})) {
        // Every configuration of every known issuer is read: a malformed one must not break the rest.
        if (!config || typeof config !== 'object') continue;
        if (protocolFormat && config.format && config.format !== protocolFormat) continue;
        if (config.credential_metadata) {
          configs.push({ configId, config, metadata: config.credential_metadata });
        }
      }
      configsByIssuer.push(configs);
    }

    return configsByIssuer;
  }
}

function findNewestOfType(configs: DescribedConfiguration[], specificTypes: string[]): DescribedConfiguration | null {
  const typeNames = new Set(specificTypes.map(normalizeTypeName));
  let newest: DescribedConfiguration | null = null;
  let newestVersion = -Infinity;

  for (const candidate of configs) {
    // Only W3C configurations declare types, so a W3C credential never takes the metadata of an SD-JWT one.
    const declaredTypes = candidate.config.credential_definition?.type;
    if (!Array.isArray(declaredTypes)) continue;

    const parsed = VERSIONED_CONFIG_ID.exec(candidate.configId);
    const isOfType = declaredTypes.some(t => specificTypes.includes(t))
      || (parsed !== null && typeNames.has(normalizeTypeName(parsed[1])));
    const version = parsed ? Number(parsed[2]) : 0;

    if (isOfType && version > newestVersion) {
      newest = candidate;
      newestVersion = version;
    }
  }

  return newest;
}

/** `LEARCredentialEmployee` and `learcredential.employee` are the same type written in two ways. */
function normalizeTypeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}
