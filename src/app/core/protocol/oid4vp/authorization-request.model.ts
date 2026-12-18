export interface AuthorizationRequestOID4VP {
  scope?: string[];
  responseType: string;
  responseMode: string;
  clientId: string;
  clientIdScheme?: string;
  state: string;
  nonce: string;
  responseUri: string;
  dcqlQuery?: DcqlQuery;
  clientMetadata?: ClientMetadata;
  /** True when the verifier's certificate chain ends in a configured trust anchor. */
  verifierTrusted?: boolean;
}

export interface ClientMetadata {
  client_name: string;
  logo_uri: string;
  client_uri: string;
  policy_uri: string;
  tos_uri: string;
  contacts: string[];
  [key: string]: any;
}

export interface DcqlQuery {
  credentials: DcqlCredentialQuery[];
}

export interface DcqlCredentialQuery {
  id: string;
  format: string;
  meta?: Record<string, unknown>;
  claims?: DcqlClaimQuery[];
  /** Alternative combinations of claim ids, most preferred first (DCQL). */
  claim_sets?: string[][];
}

export interface DcqlClaimQuery {
  id?: string;
  /** Keys, array indexes, and null (OID4VP 1.0) or '*' for "every element of the array". */
  path: (string | number | null)[];
  values?: unknown[];
}
