export const PRE_AUTH_CODE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:pre-authorized_code';

/**
 * Time the holder has to decide, with no visible countdown. It stays under the issuer's access
 * token lifetime (15 min), which the wallet needs to notify the issuer of the decision.
 */
export const DECISION_WINDOW_MS = 10 * 60 * 1000;
