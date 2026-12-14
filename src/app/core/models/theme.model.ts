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
    /**
     * Optional colour of the main actions (buttons), when the primary colour does not work as one: a tenant
     * whose primary colour is white draws white buttons on a white page (UX CGCOM, punto 4). Falls back to primary.
     */
    action?: {
      background?: string;
      text?: string;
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
}
