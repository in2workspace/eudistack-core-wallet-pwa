(function (window) {
  window.env = window.env || {};

  // Environment variables
  // Local dev: explicit override pointing at the local EBW.
  // In STG/PROD these are empty so the bundle derives them from window.location.
  window["env"]["server_url"] = "http://localhost:8083/wallet";
  window["env"]["websocket_url"] = "ws://localhost:8083/wallet";

  window["env"]["logs_enabled"] = "false";
  window["env"]["wallet_mode"] = "";
  window["env"]["preferred_grant"] = "auto";
  window["env"]["oid4vci_redirect_uri"] = "";
  window["env"]["wia"] = "eyJhbGciOiJFUzI1NiIsInR5cCI6IndhbGxldC1hdHRlc3RhdGlvbitqd3QifQ.eyJpc3MiOiJkZXYtd2FsbGV0LXByb3ZpZGVyIiwic3ViIjoiZXVkaXN0YWNrLXdhbGxldCIsImlhdCI6MTc3MjUyODY1MCwiZXhwIjoxODA0MDY0NjUwLCJjbmYiOnsiandrIjp7Imt0eSI6IkVDIiwiY3J2IjoiUC0yNTYiLCJ4IjoiRXdEd1NSYmpaNWRtNlJPYVVyZXVTaGszX3VNc3RQR2NrN1RaQW9kaHNBVSIsInkiOiI5VFBuN1lCdVFxOXd5SVhjVHdnbFljTmZlbHQ4UEJjbUYwQTR0N1h0MTdFIn19fQ.N94-hIxp7n55y6L_uZQ_dCod5xsTMQ5JID_BwZjJyDhDJIcCCTBUollyb7cfjO29wVhlgsliurCyEGAFuWOqTA";
  window["env"]["wia_instance_key_jwk"] = '{"kty":"EC","crv":"P-256","x":"EwDwSRbjZ5dm6ROaUreuShk3_uMstPGck7TZAodhsAU","y":"9TPn7YBuQq9wyIXcTwglYcNfelt8PBcmF0A4t7Xt17E","d":"ccj3b6F3ZJm8Zo6CSvsqHTUSQjq2JTpRVY1ugEVKtOw"}';
  window["env"]["verifier_trust_anchors"] = "";
  window["env"]["issuer_trust_anchors"] = "";
  window["env"]["trusted_issuers"] = "";
  // Native app only: tenant fixed at build time.
  window["env"]["tenant"] = "";
})(this);
