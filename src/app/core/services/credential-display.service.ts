import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { IssuerMetadataCacheService } from './issuer-metadata-cache.service';
import { CredentialMetadata, ClaimDefinition, MetadataDisplay } from '../models/dto/CredentialIssuerMetadata';
import { VerifiableCredential } from '../models/verifiable-credential';
import { ThemeService } from './theme.service';
import { DisplayField, DisplayFieldItem, DisplaySection } from '../models/display-field.model';

@Injectable({ providedIn: 'root' })
export class CredentialDisplayService {

  private readonly issuerMetadataCache = inject(IssuerMetadataCacheService);
  private readonly translate = inject(TranslateService);
  private readonly theme = inject(ThemeService);

  private resolveDisplayName(displays: MetadataDisplay[] | undefined, fallback: string): string {
    if (displays?.length) {
      const lang = this.translate.currentLang || this.translate.defaultLang;
      return displays.find(d => d.locale === lang)?.name
        ?? displays.find(d => d.locale === 'en')?.name
        ?? displays[0].name;
    }
    return fallback;
  }

  /**
   * Resolves credential metadata from the issuer metadata cache (runtime, from OID4VCI/OID4VP
   * flows). Returned as-is, including when `claims` is empty/absent — display-only metadata
   * (name, no claims) is still useful to `getDisplayName()`. Callers that need claims check
   * `meta?.claims?.length` themselves.
   */
  async resolveMetadata(credential: VerifiableCredential): Promise<CredentialMetadata | null> {
    return this.issuerMetadataCache.findCredentialMetadata(
      credential.id, credential.type, credential.credentialFormat
    );
  }

  // ── Core: shared field generation from claims ────────

  /**
   * Builds a flat list of DisplayField from a credentialSubject and metadata claims.
   * Used by both the acceptance preview and the detail/card views.
   */
  buildFieldsFromClaims(subject: any, meta: CredentialMetadata): DisplayField[] {
    if (!subject || !meta?.claims?.length) return [];

    const fields: DisplayField[] = [];
    for (const claim of meta.claims) {
      const field = this.fieldFromClaim(subject, claim);
      if (field) fields.push(field);
    }
    return fields;
  }

  private fieldFromClaim(subject: any, claim: ClaimDefinition): DisplayField | null {
    const value = resolveByPath(subject, claim.path);
    if (isEmptyValue(value)) return null;

    const label = this.resolveDisplayName(claim.display, claim.path[claim.path.length - 1]);

    // Array of objects (e.g. powers) → structured items
    if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'object') {
      return {
        label,
        value: '',
        structured: value.map((item: Record<string, unknown>) => this.formatObjectItem(item)),
      };
    }

    return { label, value: stringifyValue(value) };
  }

  // ── Card view ────────────────────────────────────────

  /**
   * Returns the summary fields for the card view (scalar values only): the claims the tenant configures for the
   * credential type (`cardFields` of theme.json), in that order, or else the first 3 claims of the metadata. When
   * the configuration names no claim that the credential has, the default applies.
   */
  async getCardFields(credential: VerifiableCredential): Promise<DisplayField[]> {
    const meta = await this.resolveMetadata(credential);
    if (!meta?.claims?.length) return [];

    const configured = this.configuredCardFields(credential, meta);
    if (configured.length > 0) return configured;

    return this.buildFieldsFromClaims(credential.credentialSubject, meta)
      .filter(f => !f.structured && !!f.value)
      .slice(0, 3);
  }

  private configuredCardFields(credential: VerifiableCredential, meta: CredentialMetadata): DisplayField[] {
    const names = this.theme.cardFieldsFor(credential.type);
    if (!names || !credential.credentialSubject) return [];
    const fields: DisplayField[] = [];
    for (const name of names) {
      const claim = meta.claims?.find(c => c.path[c.path.length - 1] === name || c.path.join('.') === name);
      const field = claim ? this.fieldFromClaim(credential.credentialSubject, claim) : null;
      if (field && !field.structured && field.value) fields.push(field);
    }
    return fields;
  }

  // ── Detail view ──────────────────────────────────────

  /** Returns all sections with fields for the detail modal. */
  async getDetailSections(credential: VerifiableCredential): Promise<DisplaySection[]> {
    const meta = await this.resolveMetadata(credential);
    if (!meta?.claims?.length) return [];

    return this.createSectionsFromClaims(credential.credentialSubject, meta);
  }

  // ── Display name & format ────────────────────────────

  async getDisplayName(credential: VerifiableCredential): Promise<string> {
    const meta = await this.resolveMetadata(credential);
    const name = this.resolveDisplayName(meta?.display, '');
    if (name) return name;

    const types = credential.type?.filter(t => t !== 'VerifiableCredential') ?? [];
    return types[0] ?? 'Credential';
  }

  getFormatLabel(credential: VerifiableCredential): string {
    switch (credential.credentialFormat) {
      case 'DC_SD_JWT': return 'dc+sd-jwt';
      case 'JWT_VC': case 'JWT_VC_JSON': return 'jwt_vc_json';
      case 'CWT_VC': return 'cwt_vc';
      default: return credential.credentialFormat ?? '';
    }
  }

  private formatObjectItem(obj: Record<string, unknown>): DisplayFieldItem {
    if ('function' in obj && 'domain' in obj) {
      const fn = this.translatePower(stringifyValue(obj['function']));
      const domain = stringifyValue(obj['domain']);
      const actions = (Array.isArray(obj['action']) ? obj['action'] : [obj['action']])
        .map(action => this.translatePower(stringifyValue(action)));
      return { label: `${fn} (${domain})`, value: actions.join(', '), values: actions };
    }

    const entries = Object.entries(obj)
      .filter(([k, v]) => v != null && v !== '' && k !== 'type' && k !== 'id')
      .slice(0, 2);

    if (entries.length > 0) {
      return {
        label: humanizeKey(String(entries[0][0])),
        value: entries.map(([, v]) => stringifyValue(v)).join(' — '),
        entries: describeObject(obj),
      };
    }

    return { label: '', value: stringifyValue(obj), entries: describeObject(obj) };
  }

  /** Power functions/actions are issuer-defined identifiers; unknown ones are shown as issued. */
  private translatePower(value: string): string {
    const key = `vc-fields.power.${value.toLowerCase()}`;
    const translated = this.translate.instant(key);
    return translated === key ? value : translated;
  }

  // ── Section builder ─────────────────────────────────

  /** Every claim of the metadata gets a field, flagged as `empty` when it has no data. */
  createSectionsFromClaims(subject: any, meta: CredentialMetadata): DisplaySection[] {
    const arraySections: DisplaySection[] = [];
    const groups = new Map<string, { claim: ClaimDefinition; value: unknown }[]>();

    for (const claim of meta.claims) {
      const value = resolveByPath(subject, claim.path);

      // Array of objects → dedicated section. An empty one stays with its sibling claims.
      if (!isEmptyValue(value) && Array.isArray(value) && typeof value[0] === 'object') {
        const title = this.resolveDisplayName(claim.display, claim.path[claim.path.length - 1]);
        arraySections.push({
          section: title,
          fields: [{
            label: title,
            value: '',
            structured: value.map((item: any) => this.formatObjectItem(item)),
          }],
        });
        continue;
      }

      const sectionKey = claim.path.length >= 2
        ? claim.path.slice(0, -1).join('.')
        : 'General';

      if (!groups.has(sectionKey)) groups.set(sectionKey, []);
      groups.get(sectionKey)!.push({ claim, value });
    }

    const scalarSections = Array.from(groups.entries()).map(([key, items]) => ({
      section: humanizeKey(key.split('.').pop() ?? key),
      fields: items.map(({ claim, value }): DisplayField => {
        const label = this.resolveDisplayName(claim.display, claim.path[claim.path.length - 1]);
        return isEmptyValue(value)
          ? { label, value: '', empty: true }
          : { label, value: stringifyValue(value) };
      }),
    }));

    return [...scalarSections, ...arraySections];
  }
}

// ── Utilities (module-private) ───────────────────────

function resolveByPath(obj: any, path: string[]): unknown {
  const normalized = path[0] === 'credentialSubject' ? path.slice(1) : path;

  // Try direct resolution first.
  const direct = walkPath(obj, normalized);
  if (direct !== undefined) return direct;

  // SD-JWT schema paths are flat (e.g. ["mandator","commonName"]) but the
  // normaliser may have wrapped them under "mandate". Try through "mandate".
  if (obj?.mandate && normalized[0] !== 'mandate') {
    return walkPath(obj.mandate, normalized);
  }

  return undefined;
}

function walkPath(obj: any, path: string[]): unknown {
  let current = obj;
  for (const key of path) {
    if (current == null) return undefined;
    current = current[key];
  }
  return current === undefined ? undefined : current;
}

/**
 * A claim has no data when it is absent, a blank string, an object without properties
 * or a list made only of such values. `false` and `0` are data.
 */
function isEmptyValue(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.every(isEmptyValue);
  return typeof value === 'object' && Object.keys(value).length === 0;
}

function stringifyValue(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(v => stringifyValue(v)).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** The attributes that have a value, with the ones that identify the object (`id`, `type`) first. */
function describeObject(obj: Record<string, unknown>): DisplayField[] {
  const { id, type, ...rest } = obj;
  return Object.entries({ ID: id, type, ...rest })
    .map(([key, value]) => ({ label: humanizeKey(key), value: stringifyValue(value) }))
    .filter(({ value }) => value !== '');
}

/** `gx:digestSRI` → `Digest SRI`: the namespace of a JSON-LD term says nothing to the holder. */
function humanizeKey(str: string): string {
  const spaced = str
    .replace(/^[a-z]+:/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
