export interface Theme {
  tenantDomain: string;
  branding: {
    name: string;
    primaryColor: string;
    primaryContrastColor: string;
    secondaryColor: string;
    secondaryContrastColor: string;
    logoUrl: string | null;
    logoDarkUrl: string | null;
    faviconUrl: string | null;
    pwaIconUrl: string | null;

    /** Optional per-context color overrides. All fields fallback to primary/secondary when omitted. */
    card?: {
      background?: string;
      gradientEnd?: string;
      text?: string;
    };
    auth?: {
      background?: string;
      gradientEnd?: string;
    };
  };
  content: {
    links: { label: string; url: string }[];
    footer: string | null;
    knowledgeBaseUrl?: string | null;

    // --- EUD-135 (AD-4) ---
    /** Tenant support mailbox. Overrides SUPPORT_EMAIL when present and schema-valid. */
    supportEmail?: string | null;
    /** Tenant issue tracker (https only) for the About section's "report a bug" action. Overrides ISSUE_TRACKER_URL when present and schema-valid. */
    issueTrackerUrl?: string | null;
    /**
     * Tenant "contact support" destination (https only) — e.g. a tenant's own
     * ticketing site. Consumed by the in-app error popups' support link
     * (SupportChannelService); distinct from issueTrackerUrl, which is the
     * wallet-pwa's own GitHub bug tracker, not a tenant support channel.
     * Overrides SUPPORT_URL when present and schema-valid.
     */
    supportUrl?: string | null;
    walletUrl?: string | null;
    walletUrlTest?: string | null;
    showWalletUrlTest?: boolean;
  };
  i18n: {
    defaultLang: string;
    available: string[];
  };
  /**
   * Optional. Claims shown on the card of each credential type, in this order: credential type -> claim names.
   * A claim name is the last segment of its path in the issuer metadata (`firstName`) or the whole path with dots
   * (`mandatee.firstName`). Without the block, for a type that is not in it, or when no named claim exists in the
   * credential, the card shows the first claims of the metadata.
   * Example: `"cardFields": { "DoctorID": ["fullName", "collegeName", "membershipNumber"] }`.
   */
  cardFields?: Record<string, string[]>;
}

/**
 * The `cardFields` block of a theme, or `null` when it is missing or has the wrong shape. Entries that are not a
 * non-empty list of claim names are dropped, so one wrong entry does not hide the others.
 */
export function sanitizeCardFields(raw: unknown): Record<string, string[]> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const result: Record<string, string[]> = {};
  for (const [type, names] of Object.entries(raw)) {
    if (!Array.isArray(names)) continue;
    const valid = names.filter((name): name is string => typeof name === 'string' && name.trim() !== '');
    if (valid.length > 0 && valid.length === names.length) {
      result[type] = valid.map(name => name.trim());
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}
