import { Inject, Injectable } from '@nestjs/common';
import { EnvService } from '../../config/env.service.js';

export class CarrierTransportError extends Error {
  constructor(readonly kind: 'TIMEOUT' | 'NETWORK' | 'HTTP' | 'INVALID_RESPONSE', readonly status?: number) {
    super(`Carrier transport ${kind.toLowerCase()}`);
  }
}

@Injectable()
export class CarrierHttpClient {
  constructor(@Inject(EnvService) private readonly env: EnvService) {}

  /** One attempt only. Callers decide how to reconcile an UNKNOWN result. */
  async requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
    const timeout = AbortSignal.timeout(this.env.carrierRequestTimeoutMs);
    const signal = init.signal ? AbortSignal.any([timeout, init.signal]) : timeout;
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal, redirect: 'error' });
    } catch {
      throw new CarrierTransportError(signal.aborted ? 'TIMEOUT' : 'NETWORK');
    }
    if (!response.ok) throw new CarrierTransportError('HTTP', response.status);
    try {
      return await response.json() as T;
    } catch {
      throw new CarrierTransportError(signal.aborted ? 'TIMEOUT' : 'INVALID_RESPONSE');
    }
  }
}
