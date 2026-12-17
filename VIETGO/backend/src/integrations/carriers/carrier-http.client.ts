import { Inject, Injectable } from '@nestjs/common';
import { EnvService } from '../../config/env.service.js';

export class CarrierTransportError extends Error {
  constructor(readonly kind: 'TIMEOUT' | 'NETWORK' | 'HTTP' | 'INVALID_RESPONSE', readonly status?: number) {
    super(`Carrier transport ${kind.toLowerCase()}`);
  }
}

interface JsonHttpResponse<T> {
  status: number;
  body: T;
}

@Injectable()
export class CarrierHttpClient {
  constructor(@Inject(EnvService) private readonly env: EnvService) {}

  /** One attempt only. Callers decide how to reconcile an UNKNOWN result. */
  requestJson<T>(url: string, init?: RequestInit): Promise<T>;
  requestJson<T>(url: string, init: RequestInit, options: { includeHttpStatus: true }): Promise<JsonHttpResponse<T>>;
  async requestJson<T>(url: string, init: RequestInit = {}, options?: { includeHttpStatus: true }): Promise<T | JsonHttpResponse<T>> {
    const timeout = AbortSignal.timeout(this.env.carrierRequestTimeoutMs);
    const signal = init.signal ? AbortSignal.any([timeout, init.signal]) : timeout;
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal, redirect: 'error' });
    } catch {
      throw new CarrierTransportError(signal.aborted ? 'TIMEOUT' : 'NETWORK');
    }
    if (!response.ok && !options?.includeHttpStatus) throw new CarrierTransportError('HTTP', response.status);
    try {
      const body = await response.json() as T;
      return options?.includeHttpStatus ? { status: response.status, body } : body;
    } catch {
      throw new CarrierTransportError(signal.aborted ? 'TIMEOUT' : 'INVALID_RESPONSE', options?.includeHttpStatus ? response.status : undefined);
    }
  }
}
