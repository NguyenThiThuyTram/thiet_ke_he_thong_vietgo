import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { UnavailableCarrierAdapter } from '../unavailable-carrier.adapter.js';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../carrier-http.client.js';
import { CarrierQuoteCatalog, QuoteMappingError } from '../quote-catalog.js';
import type { CarrierRateResult, NormalizedRateRequest } from '../interfaces/carrier-adapter.js';
import { amount, baseUrl, CarrierBusinessError, emptyRate, failure, InvalidQuoteResponse, object, result } from '../quote-transport.js';

export function pickupAddressHash(address: string): string {
  return createHash('sha256').update(address.normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim()).digest('hex');
}
function verifiedStreet(address: string, streets: string[] | undefined): string | undefined {
  // Never split an arbitrary detailed address into guessed administrative fields.
  return streets?.find(street => address.normalize('NFC').toLocaleLowerCase('vi').startsWith(`${street.normalize('NFC').toLocaleLowerCase('vi')},`)
    || address.normalize('NFC').toLocaleLowerCase('vi') === street.normalize('NFC').toLocaleLowerCase('vi'));
}

@Injectable()
export class GhtkAdapter extends UnavailableCarrierAdapter {
  readonly carrier = 'GHTK' as const;
  constructor(@Inject(EnvService) private readonly env: EnvService,
    @Inject(CarrierHttpClient) private readonly http: CarrierHttpClient,
    @Inject(CarrierQuoteCatalog) private readonly catalog: CarrierQuoteCatalog) { super(); }

  override async getRates(input: NormalizedRateRequest): Promise<CarrierRateResult> {
    const signal = AbortSignal.timeout(Math.min(this.env.carrierRequestTimeoutMs, 9500));
    try {
      const base = baseUrl(this.env.ghtkBaseUrl, ['https://services.giaohangtietkiem.vn', 'https://services-staging.ghtklab.com']);
      if (!this.env.ghtkToken) throw new CarrierBusinessError();
      const catalog = this.catalog.load();
      const sender = this.catalog.address(catalog, input.sender).ghtk, receiver = this.catalog.address(catalog, input.receiver).ghtk;
      if (!sender || !receiver) throw new QuoteMappingError();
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
          for (const extra of fee.extFees) amount(object(extra).amount);
        }
        // extFees are not summed; ETA not documented. Inclusive fee requires explicit account evidence.
        rate.totalFeeVnd = proShape ? amount(fee.fee) : catalog.ghtkInclusiveFeeEvidence ? rate.shippingFeeVnd : null;
        return rate;
      }));
      const rates = calls.flatMap(c => c.status === 'fulfilled' && c.value ? [c.value] : []);
      if (rates.length) return result(rates);
      const rejected = calls.find(c => c.status === 'rejected');
      if (rejected?.status === 'rejected') throw rejected.reason;
      return result([]);
    } catch (error) { return failure(error, signal); }
  }
}
