import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { UnavailableCarrierAdapter } from '../unavailable-carrier.adapter.js';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient, CarrierTransportError } from '../carrier-http.client.js';
import { CarrierQuoteCatalog, QuoteMappingError, type QuoteCatalog } from '../quote-catalog.js';
import type { CarrierRateResult, CarrierTrackingResult, ContactAddress, NormalizedRateRequest } from '../interfaces/carrier-adapter.js';
import { GhtkResolutionCache, resolveGhtkAddress, type ParsedAddress } from './ghtk-address-resolver.js';
import { amount, baseUrl, CarrierBusinessError, emptyRate, failure, InvalidQuoteResponse, object, result } from '../quote-transport.js';

export function pickupAddressHash(address: string): string {
  return createHash('sha256').update(address.normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim()).digest('hex');
}
function verifiedStreet(address: string, streets: string[] | undefined): string | undefined {
  // Never split an arbitrary detailed address into guessed administrative fields.
  return streets?.find(street => address.normalize('NFC').toLocaleLowerCase('vi').startsWith(`${street.normalize('NFC').toLocaleLowerCase('vi')},`)
    || address.normalize('NFC').toLocaleLowerCase('vi') === street.normalize('NFC').toLocaleLowerCase('vi'));
}
class AddressResolutionError extends Error {
  constructor(readonly code: 'CARRIER_MAPPING_MISSING' | 'INVALID_ADDRESS') { super(code); }
}

@Injectable()
export class GhtkAdapter extends UnavailableCarrierAdapter {
  readonly carrier = 'GHTK' as const;
  private readonly resolutionCache = new GhtkResolutionCache();
  private readonly revisions = new WeakMap<QuoteCatalog, string>();
  constructor(@Inject(EnvService) private readonly env: EnvService,
    @Inject(CarrierHttpClient) private readonly http: CarrierHttpClient,
    @Inject(CarrierQuoteCatalog) private readonly catalog: CarrierQuoteCatalog) { super(); }

  override async getTracking(trackingCode: string): Promise<CarrierTrackingResult> {
    const base = baseUrl(this.env.ghtkBaseUrl, ['https://services.giaohangtietkiem.vn', 'https://services-staging.ghtklab.com']);
    if (!this.env.ghtkToken || !trackingCode || trackingCode === '.' || trackingCode === '..') {
      throw new Error('GHTK tracking unavailable');
    }
    const headers: Record<string, string> = { Token: this.env.ghtkToken };
    if (this.env.ghtkPartnerCode) headers['X-Client-Source'] = this.env.ghtkPartnerCode;
    const response = object(await this.http.requestJson(
      `${base}/services/shipment/v2/${encodeURIComponent(trackingCode)}`, { method: 'GET', headers },
    ));
    if (response.success !== true) throw new InvalidQuoteResponse();
    const order = object(response.order);
    if (order.label_id !== trackingCode || !['string', 'number'].includes(typeof order.status)) {
      throw new InvalidQuoteResponse();
    }
    const rawStatus = String(order.status);
    if (!/^-?\d{1,4}$/.test(rawStatus)) throw new InvalidQuoteResponse();
    const modified = typeof order.modified === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(order.modified)
      ? new Date(order.modified.replace(' ', 'T') + '+07:00') : null;
    const eventTime = modified && Number.isFinite(modified.getTime()) ? modified.toISOString() : null;
    return { carrierTrackingCode: trackingCode, rawStatus, events: [
      { carrierEventId: null, rawStatus, eventTime, description: null },
    ] };
  }

  private async resolveAddress(catalog: QuoteCatalog, contact: ContactAddress, base: string, signal: AbortSignal, scopeBase: string) {
    const mapping = this.catalog.address(catalog, contact);
    // Preserve reviewed legacy mappings; never infer an old/new crosswalk.
    const model = mapping.ghn && 'wardId' in mapping.ghn ? 'new' : 'legacy';
    if (mapping.ghtk && (model === 'legacy' || verifiedStreet(contact.address, mapping.ghtk.streets))) return mapping.ghtk;
    const scope = `${scopeBase}:${contact.provinceCode}:${contact.wardCode}`;
    const resolved = await this.resolutionCache.resolve(scope, contact.address, async () => {
      if (signal.aborted) throw signal.reason;
      const query = new URLSearchParams({ address: `${contact.address}, ${mapping.wardName}, ${mapping.districtName ? mapping.districtName + ', ' : ''}${mapping.provinceName}` });
      const headers: Record<string, string> = { Token: this.env.ghtkToken, 'Content-Type': 'application/json' };
      if (this.env.ghtkPartnerCode) headers['X-Client-Source'] = this.env.ghtkPartnerCode;
      const parsed = object(await this.http.requestJson(`${base}/open/api/v1/address/parse-address?${query}`, { method: 'GET', headers, signal })) as unknown as ParsedAddress;
      if (typeof parsed.success !== 'boolean') throw new InvalidQuoteResponse();
      return resolveGhtkAddress({ province: mapping.provinceName, ward: mapping.wardName, model, district: mapping.districtName }, parsed);
    });
    if (resolved.status !== 'RESOLVED') throw new AddressResolutionError(resolved.errorCode);
    return resolved.mapping;
  }

  override async getRates(input: NormalizedRateRequest): Promise<CarrierRateResult> {
    const signal = AbortSignal.timeout(Math.min(this.env.carrierRequestTimeoutMs, 9500));
    try {
      const base = baseUrl(this.env.ghtkBaseUrl, ['https://services.giaohangtietkiem.vn', 'https://services-staging.ghtklab.com']);
      if (!this.env.ghtkToken) throw new CarrierBusinessError();
      const catalog = this.catalog.load();
      let revision = this.revisions.get(catalog);
      if (!revision) { revision = createHash('sha256').update(JSON.stringify(catalog)).digest('hex'); this.revisions.set(catalog, revision); }
      const account = createHash('sha256').update(this.env.ghtkToken + '\0' + (this.env.ghtkPartnerCode ?? '')).digest('hex');
      const scope = `${base}:${account}:${revision}`;
      const [sender, receiver] = await Promise.all([
        this.resolveAddress(catalog, input.sender, base, signal, scope),
        this.resolveAddress(catalog, input.receiver, base, signal, scope),
      ]);
      if (signal.aborted) throw signal.reason;
      const mappings = catalog.services.filter(s => s.carrier === 'GHTK');
      if (!mappings.length) throw new QuoteMappingError();
      const calls = await Promise.allSettled(mappings.map(async mapping => {
        const query = new URLSearchParams({ pick_province: sender.province, pick_ward: sender.ward, pick_address: input.sender.address,
          province: receiver.province, ward: receiver.ward, address: input.receiver.address,
          weight: String(input.parcel.weightGrams), transport: mapping.transport! });
        if (sender.district) query.set('pick_district', sender.district);
        if (receiver.district) query.set('district', receiver.district);
        const pickup = catalog.ghtkRegisteredPickups?.find(p => p.provinceCode === input.sender.provinceCode && p.wardCode === input.sender.wardCode && p.addressSha256 === pickupAddressHash(input.sender.address));
        if (pickup) query.set('pick_address_id', pickup.pickAddressId);
        const pickupStreet = verifiedStreet(input.sender.address, sender.streets), deliveryStreet = verifiedStreet(input.receiver.address, receiver.streets);
        if (pickupStreet) query.set('pick_street', pickupStreet);
        if (deliveryStreet) query.set('street', deliveryStreet);
        if (input.parcel.declaredValueVnd !== null) query.set('value', input.parcel.declaredValueVnd);
        // Fee API has no documented COD/payer/dimension parameters: never send booking fields.
        const headers: Record<string, string> = { Token: this.env.ghtkToken };
        if (this.env.ghtkPartnerCode) headers['X-Client-Source'] = this.env.ghtkPartnerCode;
        const response = object(await this.http.requestJson(`${base}/services/shipment/fee?${query}`, {
          method: 'GET', headers, signal }));
        if (response.success !== true) throw new CarrierBusinessError();
        const fee = object(response.fee);
        if (typeof fee.delivery !== 'boolean') throw new InvalidQuoteResponse();
        if (!fee.delivery) return null;
        const rate = emptyRate(mapping.serviceCode, mapping.serviceName);
        // Official pro-docs.ghtk.vn §3.2 documents this response shape for the SAME
        // /services/shipment/fee endpoint: fee is inclusive; ship_fee_only is base freight.
        // Keep conservative legacy semantics when that distinguishing field is absent.
        const proShape = Object.hasOwn(fee, 'ship_fee_only');
        rate.shippingFeeVnd = amount(proShape ? fee.ship_fee_only : fee.fee); rate.serviceFeeVnd = amount(fee.insurance_fee);
        if (fee.extFees !== undefined) {
          if (!Array.isArray(fee.extFees)) throw new InvalidQuoteResponse();
          const values = fee.extFees.map(extra => amount(object(extra).amount));
          if (values.every(value => value !== null)) rate.surchargeFeeVnd = amount(values.reduce((sum, value) => sum + BigInt(value!), 0n).toString());
        }
        // Breakdown only: never add extFees again to the authoritative inclusive total.
        // ETA is not documented. Legacy inclusive fee still requires explicit account evidence.
        rate.totalFeeVnd = proShape ? amount(fee.fee) : catalog.ghtkInclusiveFeeEvidence ? rate.shippingFeeVnd : null;
        return rate;
      }));
      const rates = calls.flatMap(c => c.status === 'fulfilled' && c.value ? [c.value] : []);
      if (rates.length) return result(rates);
      const rejected = calls.find(c => c.status === 'rejected');
      if (rejected?.status === 'rejected') throw rejected.reason;
      return result([]);
    } catch (error) {
      if (error instanceof AddressResolutionError) return { status: 'FAILED', rates: [], rawReference: null, errorCode: error.code };
      if (error instanceof CarrierTransportError && [401, 403].includes(error.status ?? 0)) {
        return { status: 'FAILED', rates: [], rawReference: null, errorCode: 'CARRIER_CONFIG_ERROR' };
      }
      return failure(error, signal);
    }
  }
}
