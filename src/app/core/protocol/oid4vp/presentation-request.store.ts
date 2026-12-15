import { Injectable } from '@angular/core';
import { ClientMetadata, DcqlQuery } from './authorization-request.model';

/** Validated OID4VP requests, handed to the selector by a one-time id instead of through the URL. */
export interface PendingPresentationRequest {
  responseUri: string;
  state: string;
  nonce: string;
  clientId: string;
  dcqlQuery?: DcqlQuery;
  clientMetadata?: ClientMetadata;
  /** Ids of the wallet's own credentials that match the request; re-read from the store by the selector. */
  credentialIds: string[];
  verifierTrusted: boolean;
}

@Injectable({ providedIn: 'root' })
export class PresentationRequestStore {
  private pending: { id: string; request: PendingPresentationRequest } | null = null;

  /** Keeps the validated request in memory (one at a time) and returns its one-time id. */
  public put(request: PendingPresentationRequest): string {
    const id = globalThis.crypto.randomUUID();
    this.pending = { id, request };
    return id;
  }

  /** Returns the request for `id` once; any later call, or an unknown id, gets undefined. */
  public take(id: string | null | undefined): PendingPresentationRequest | undefined {
    if (!id || !this.pending || this.pending.id !== id) return undefined;
    const { request } = this.pending;
    this.pending = null;
    return request;
  }
}
