import { Inject, Injectable, Logger } from '@nestjs/common';
import { UnavailableCarrierAdapter } from '../unavailable-carrier.adapter.js';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient, CarrierTransportError } from '../carrier-http.client.js';
import { CarrierQuoteCatalog, QuoteMappingError, type AddressMapping, type QuoteCatalog } from '../quote-catalog.js';
import type { BookingPreparation, CarrierBookingResult, CarrierRateResult, CarrierTrackingResult, NormalizedBookingRequest, NormalizedRateRequest } from '../interfaces/carrier-adapter.js';
import { amount, baseUrl, CarrierBusinessError, emptyRate, failure, InvalidQuoteResponse, object, requestAmount, result } from '../quote-transport.js';
import { bookingPayload, bookingResult, ghnHttpErrorCode, lookupBookingResult, unresolvedBooking, validClientOrderCode } from './ghn-booking.js';
import { createOrderDiagnostic } from './ghn-booking-diagnostics.js';
import { ghnLeadtimeEta } from './ghn-eta.js';
import { legacyQuoteAddress, sandboxConversionFailure } from './ghn-quote-address.js';
import { ghnFeeBreakdown, optionalGhnFee, type GhnOrderFees } from './ghn-fees.js';

const GHN_SANDBOX_BASE_URL = 'https://dev-online-gateway.ghn.vn';
const GHN_SANDBOX_CREATE_URL = `${GHN_SANDBOX_BASE_URL}/shiip/public-api/v2/shipping-order/create`;
const GHN_SANDBOX_LOOKUP_URL = `${GHN_SANDBOX_BASE_URL}/shiip/public-api/v2/shipping-order/detail-by-client-code`;
const QUOTE_LEADTIME_TIMEOUT_MS = 3000;
type QuoteEndpoint = 'available-services' | 'fee' | 'leadtime';

function bookingTransportFailure(error: unknown, reference: string, httpStatus?: number): CarrierBookingResult {
  if (error instanceof CarrierTransportError && error.kind === 'TIMEOUT') return unresolvedBooking('CARRIER_TIMEOUT', reference);
  if (error instanceof CarrierTransportError && error.kind === 'NETWORK') return unresolvedBooking('CARRIER_NETWORK_ERROR', reference);
  if (error instanceof CarrierTransportError) return unresolvedBooking(ghnHttpErrorCode(error.status) ?? 'BOOKING_INVALID_RESPONSE', reference);
  if (error instanceof InvalidQuoteResponse) return unresolvedBooking(ghnHttpErrorCode(httpStatus) ?? 'BOOKING_INVALID_RESPONSE', reference);
  return unresolvedBooking('BOOKING_INTERNAL_ERROR', reference);
}

function route(a: AddressMapping, address: string, side: 'from' | 'to', services: boolean): Record<string, unknown> {
  if (!a.ghn) throw new QuoteMappingError();
  if ('wardId' in a.ghn) return { [`is_new_${side}_address`]: true, [`${side}_ward_id_v2`]: a.ghn.wardId,
    [`${side}_address_v2`]: `${address}, ${a.wardName}, ${a.provinceName}` };
  return services ? { [`${side}_district`]: a.ghn.districtId } : { [`${side}_district_id`]: a.ghn.districtId, [`${side}_ward_code`]: a.ghn.wardCode };
}
function data(value: unknown): unknown {
  const body = object(value);
  if (body.code !== 200) throw new CarrierBusinessError();
  return body.data;
}

@Injectable()
export class GhnAdapter extends UnavailableCarrierAdapter {
  readonly carrier = 'GHN' as const;
  private readonly logger = new Logger(GhnAdapter.name);
  constructor(@Inject(EnvService) private readonly env: EnvService,
    @Inject(CarrierHttpClient) private readonly http: CarrierHttpClient,
    @Inject(CarrierQuoteCatalog) private readonly catalog: CarrierQuoteCatalog) { super(); }

  private sandboxCredentials(): { shopId: number; headers: Headers } | null {
    const shopId = Number(this.env.ghnShopId);
    if (this.env.ghnBaseUrl.replace(/\/$/, '') !== GHN_SANDBOX_BASE_URL || !this.env.ghnToken.trim()
      || !/^\d+$/.test(this.env.ghnShopId) || !Number.isSafeInteger(shopId) || shopId < 1) return null;
    try {
      return { shopId, headers: new Headers({ Token: this.env.ghnToken, ShopId: String(shopId) }) };
    } catch {
      return null;
    }
  }

  prepareBooking(input: NormalizedBookingRequest): BookingPreparation {
    if (this.env.ghnSandboxBookingEnabled !== true) return { kind: 'unavailable', errorCode: 'CARRIER_CONFIG_ERROR' };
    const credentials = this.sandboxCredentials();
    if (!credentials) return { kind: 'unavailable', errorCode: 'CARRIER_CONFIG_ERROR' };
    const reference = input.bookingKey;
    if (!validClientOrderCode(reference)) return { kind: 'invalid', errorCode: 'BOOKING_INVALID_INPUT' };

    let verified: QuoteCatalog;
    try {
      verified = this.catalog.load();
    } catch (error) {
      if (!(error instanceof QuoteMappingError)) throw error;
      return { kind: 'unavailable', errorCode: 'BOOKING_MAPPING_ERROR' };
    }

    let body: string;
    try {
      body = JSON.stringify(bookingPayload(this.catalog, verified, input));
    } catch (error) {
      if (error instanceof QuoteMappingError) return { kind: 'invalid', errorCode: 'BOOKING_MAPPING_ERROR' };
      if (error instanceof RangeError || error instanceof InvalidQuoteResponse) return { kind: 'invalid', errorCode: 'BOOKING_INVALID_INPUT' };
      throw error;
    }
    credentials.headers.set('Content-Type', 'application/json');
    return { kind: 'ready', dispatch: shipmentId => this.sendBooking(credentials.headers, body, reference, shipmentId) };
  }

  override async createBooking(input: NormalizedBookingRequest): Promise<CarrierBookingResult> {
    const prepared = this.prepareBooking(input);
    return prepared.kind === 'ready' ? prepared.dispatch() : unresolvedBooking(prepared.errorCode);
  }

  private async sendBooking(headers: Headers, body: string, reference: string, shipmentId?: string): Promise<CarrierBookingResult> {
    const startedAt = performance.now();
    let httpStatus: number | undefined;
    let responseBody: unknown;
    let transportError: CarrierTransportError['kind'] | undefined;
    let result: CarrierBookingResult;
    try {
      const response = await this.http.requestJson<unknown>(GHN_SANDBOX_CREATE_URL, {
        method: 'POST', headers, body,
      }, { includeHttpStatus: true });
      httpStatus = response.status;
      responseBody = response.body;
      result = bookingResult(httpStatus, responseBody, reference);
    } catch (error) {
      if (error instanceof CarrierTransportError) {
        httpStatus = error.status;
        transportError = error.kind;
      }
      result = bookingTransportFailure(error, reference, httpStatus);
    }
    try {
      const diagnostic = createOrderDiagnostic({
        shipmentId, httpStatus, body: responseBody, elapsedMs: Math.round(performance.now() - startedAt), transportError, result,
      });
      if (result.errorCode && httpStatus !== undefined) {
        const { code } = diagnostic;
        result = { ...result, apiDiagnostic: { httpStatus, responseCode: code == null || code === '[redacted]' ? null : Number(code) } };
      }
      this.logger.log(JSON.stringify(diagnostic));
    } catch { /* Logging failure cannot change the carrier outcome. */ }
    return result;
  }

  override async findBooking(reference: string): Promise<CarrierBookingResult> {
    const credentials = this.sandboxCredentials();
    if (!credentials) return unresolvedBooking('CARRIER_CONFIG_ERROR');
    if (!validClientOrderCode(reference)) return unresolvedBooking('BOOKING_INVALID_INPUT');

    const query = new URLSearchParams({ client_order_code: reference });
    try {
      const response = await this.http.requestJson<unknown>(`${GHN_SANDBOX_LOOKUP_URL}?${query}`, {
        method: 'GET', headers: credentials.headers,
      }, { includeHttpStatus: true });
      return lookupBookingResult(response.status, response.body, reference, credentials.shopId);
    } catch (error) {
      return bookingTransportFailure(error, reference);
    }
  }

  async getOrderFees(trackingCode: string): Promise<GhnOrderFees | null> {
    const credentials = this.sandboxCredentials();
    if (!credentials || !trackingCode) return null;
    const query = new URLSearchParams({ order_code: trackingCode });
    try {
      const order = object(data(await this.http.requestJson(`${GHN_SANDBOX_BASE_URL}/shiip/public-api/v2/shipping-order/soc?${query}`, {
        method: 'GET', headers: credentials.headers,
      })));
      if (order.order_code !== trackingCode) return null;
      const fees = object(order.detail);
      return { shippingFee: optionalGhnFee(fees.main_service), totalFee: optionalGhnFee(fees.total), breakdown: ghnFeeBreakdown(fees) };
    } catch {
      return null;
    }
  }

  override async getTracking(trackingCode: string): Promise<CarrierTrackingResult> {
    const credentials = this.sandboxCredentials();
    if (!credentials || !trackingCode) throw new Error('GHN tracking unavailable');
    const query = new URLSearchParams({ order_code: trackingCode });
    const order = object(data(await this.http.requestJson(
      `${GHN_SANDBOX_BASE_URL}/shiip/public-api/v2/shipping-order/detail?${query}`,
      { method: 'GET', headers: credentials.headers },
    )));
    if (order.order_code !== trackingCode || Number(order.shop_id) !== credentials.shopId
      || typeof order.status !== 'string' || !order.status.trim()) {
      throw new Error('Invalid GHN tracking response');
    }
    const rawStatus = order.status.trim();
    const date = typeof order.updated_date === 'string' ? new Date(order.updated_date) : null;
    const eventTime = date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
    return {
      carrierTrackingCode: trackingCode, rawStatus,
      events: [{ carrierEventId: null, rawStatus, eventTime, description: null }],
    };
  }

  override async getRates(input: NormalizedRateRequest): Promise<CarrierRateResult> {
    // Leave a small margin for QuotesService's outer 10s timeout.
    const signal = AbortSignal.timeout(Math.min(this.env.carrierRequestTimeoutMs, 9500));
    try {
      const base = baseUrl(this.env.ghnBaseUrl, ['https://online-gateway.ghn.vn', 'https://dev-online-gateway.ghn.vn']);
      const shopId = requestAmount(this.env.ghnShopId);
      if (!this.env.ghnToken || shopId < 1) throw new CarrierBusinessError();
      const catalog = this.catalog.load();
      let sender = this.catalog.address(catalog, input.sender), receiver = this.catalog.address(catalog, input.receiver);
      const discovery = () => ({ shop_id: shopId, ...route(sender, input.sender.address, 'from', true), ...route(receiver, input.receiver.address, 'to', true) });
      const headers = { Token: this.env.ghnToken, ShopId: String(shopId), 'Content-Type': 'application/json' };
      const call = async (endpoint: QuoteEndpoint, body: Record<string, unknown>, deadline = signal) => {
        const startedAt = performance.now();
        try {
          const url = `${base}/shiip/public-api/v2/shipping-order/${endpoint}`;
          const init = { method: 'POST', headers, body: JSON.stringify(body), signal: deadline };
          if (base === GHN_SANDBOX_BASE_URL && endpoint === 'available-services' &&
              (body.is_new_from_address || body.is_new_to_address)) {
            const response = await this.http.requestJson(url, init, { includeHttpStatus: true });
            if (response.status === 200) return data(response.body);
            if (!deadline.aborted && sandboxConversionFailure(response.status, response.body)) {
              const from = legacyQuoteAddress(catalog, sender, input.sender.address);
              const to = legacyQuoteAddress(catalog, receiver, input.receiver.address);
              if (from && to) {
                // Only quote-local mappings change. Reuse the original deadline for discovery and fee.
                sender = from;
                receiver = to;
                return data(await this.http.requestJson(url, { ...init, body: JSON.stringify(discovery()) }));
              }
            }
            throw new CarrierTransportError('HTTP', response.status);
          }
          return data(await this.http.requestJson(url, init));
        } catch (error) {
          const transport = error instanceof CarrierTransportError ? error : undefined;
          const reason = transport?.kind ?? (error instanceof CarrierBusinessError ? 'REJECTED' : 'INVALID_RESPONSE');
          this.logger.warn(JSON.stringify({
            event: 'ghn_quote_endpoint_failed', endpoint, reason, httpStatus: transport?.status,
            elapsedMs: Math.round(performance.now() - startedAt),
            fromAddressModel: sender.ghn && 'wardId' in sender.ghn ? 'new' : 'legacy',
            toAddressModel: receiver.ghn && 'wardId' in receiver.ghn ? 'new' : 'legacy',
          }));
          throw error;
        }
      };
      const available = await call('available-services', discovery());
      if (!Array.isArray(available)) throw new InvalidQuoteResponse();
      const type = input.parcel.weightGrams >= 20000 ? 5 : 2;
      const services = available.map(object);
      if (services.some(s => !Number.isSafeInteger(s.service_type_id) || typeof s.short_name !== 'string')) throw new InvalidQuoteResponse();
      if (!services.some(s => s.service_type_id === type)) return result([]);
      const mapping = catalog.services.find(s => s.carrier === 'GHN' && s.serviceTypeId === type);
      if (!mapping) throw new QuoteMappingError();
      const body: Record<string, unknown> = { ...route(sender, input.sender.address, 'from', false), ...route(receiver, input.receiver.address, 'to', false),
        service_type_id: type, weight: input.parcel.weightGrams, cod_value: requestAmount(input.codAmountVnd) };
      for (const key of ['length', 'width', 'height'] as const) {
        const value = input.parcel[`${key}Cm`];
        if (value !== null) body[key] = Math.ceil(value); // Carrier integer cm: round up, never understate parcel size.
      }
      if (input.parcel.declaredValueVnd !== null) body.insurance_value = requestAmount(input.parcel.declaredValueVnd);
      // Heavy-goods item dimensions/weights are not present in the shared snapshot.
      // Do not fabricate item metrics or quote a different parcel.
      if (type === 5) throw new QuoteMappingError();
      const fee = object(await call('fee', body));
      const rate = emptyRate(mapping.serviceCode, mapping.serviceName);
      rate.totalFeeVnd = amount(fee.total); rate.shippingFeeVnd = amount(fee.service_fee);
      rate.ghnFeeBreakdown = ghnFeeBreakdown(fee, 'quote');
      // No reliable one-to-one mapping for aggregated surcharge/service columns: keep null.
      if (!('total' in fee) && !('service_fee' in fee)) throw new InvalidQuoteResponse();
      // Reuse GHN's route for each address model. ETA is optional even when the fee succeeds.
      if (!signal.aborted) {
        try {
          const etaDeadline = AbortSignal.any([signal, AbortSignal.timeout(QUOTE_LEADTIME_TIMEOUT_MS)]);
          rate.etaExpectedAt = ghnLeadtimeEta(object(await call('leadtime', body, etaDeadline)));
        } catch { /* The fee response remains real; ETA was not supplied successfully. */ }
      }
      return result([rate]);
    } catch (error) { return failure(error, signal); }
  }
}
