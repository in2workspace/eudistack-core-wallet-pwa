export const PENDING_DEEP_LINK_KEY = 'wallet_pending_deep_link';

/** Paths a second tab forwards to the leader tab. The vc-selector is not one: it only opens from a validated request. */
export const DEEP_LINK_PATH_PREFIXES = ['/protocol/', '/tabs/credentials'] as const;

/**
 * EUD-315 (task 46): app-relative paths whose value travels in the fragment, the onboarding ticket
 * (`/t#<ticket>`) and the "it was not me" token (`/not-me#<token>`). A second tab forwards them,
 * fragment included, to the leader tab, which opens them with or without a session: their pages need none.
 * Exact paths: `/t` must not match `/tabs/...`.
 */
export const FRAGMENT_LINK_PATHS = ['/t', '/not-me'] as const;

/**
 * EUD-334 (QA): app-relative paths of wallet screens that emails link to, such as "Revisar mis dispositivos" of the
 * "Nuevo dispositivo" email. A second tab forwards them to the leader tab, which opens the screen, or keeps it for
 * after login when there is no session. Not offers: the second tab says only that it went on in the open wallet.
 */
export const SCREEN_LINK_PATH_PREFIXES = ['/tabs/devices'] as const;
