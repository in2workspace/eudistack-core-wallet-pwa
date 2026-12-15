// this file is the used when deploying (see Dockerfile);
// its values will be overwriten by env variables (see env.js & env.template.js)
export const environment = {
  production: true,
  // Derived from the current browser origin so the same build works across tenants
  // (sandbox/kpmg/dome/…). Explicit override via env.js still wins if non-empty.
  server_url: window["env"]["server_url"] || '',
  websocket_url: window["env"]["websocket_url"] || '',
  logs_enabled: window["env"]["logs_enabled"] === "true", //OPTIONAL WITH fallback
  wallet_mode: window["env"]["wallet_mode"] || 'browser', // OPTIONAL with fallback
  preferred_grant: window["env"]["preferred_grant"] || 'auto', // 'auto' | 'pre-authorized_code' | 'authorization_code'
  // Derived from the current browser origin so the same build works across tenants
  // (sandbox/kpmg/dome/…). Explicit override via env.js still wins if non-empty.
  oid4vci_redirect_uri: window["env"]["oid4vci_redirect_uri"] || `${window.location.origin}/wallet/callback`,
  wia: window["env"]["wia"] || '',
  wia_instance_key_jwk: window["env"]["wia_instance_key_jwk"] || '',
  // Base64 DER certificates (comma-separated) of the CAs trusted to identify verifiers.
  verifier_trust_anchors: window["env"]["verifier_trust_anchors"] || '',
  issuer_trust_anchors: window["env"]["issuer_trust_anchors"] || '',
  trusted_issuers: window["env"]["trusted_issuers"] || '',
  // Native app only: tenant fixed at build time.
  tenant: window["env"]["tenant"] || '',
};
