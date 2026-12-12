import { Inject, Injectable } from '@nestjs/common';
import { UnavailableCarrierAdapter } from '../unavailable-carrier.adapter.js';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../carrier-http.client.js';
import { CarrierQuoteCatalog, QuoteMappingError, type AddressMapping } from '../quote-catalog.js';
import type { CarrierRateResult, NormalizedRateRequest } from '../interfaces/carrier-adapter.js';
import { amount, baseUrl, CarrierBusinessError, emptyRate, failure, InvalidQuoteResponse, object, requestAmount, result } from '../quote-transport.js';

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
  constructor(@Inject(EnvService) private readonly env: EnvService,
    @Inject(CarrierHttpClient) private readonly http: CarrierHttpClient,
    @Inject(CarrierQuoteCatalog) private readonly catalog: CarrierQuoteCatalog) { super(); }

  override async getRates(input: NormalizedRateRequest): Promise<CarrierRateResult> {
    // Leave a small margin for QuotesService's outer10s timeout and persistence.
    const signal = AbortSignal.timeout(Math.min(this.env.carrierRequestTimeoutMs, 9500));
    try {
      const base = baseUrl(this.env.ghnBaseUrl, ['https://online-gateway.ghn.vn', 'https://dev-online-gateway.ghn.vn']);
      const shopId = requestAmount(this.env.ghnShopId);
      if (!this.env.ghnToken || shopId < 1) throw new CarrierBusinessError();
      const catalog = this.catalog.load();
      const sender = this.catalog.address(catalog, input.sender), receiver = this.catalog.address(catalog, input.receiver);
      const headers = { Token: this.env.ghnToken, ShopId: String(shopId), 'Content-Type': 'application/json' };
      const call = async (path: string, body: Record<string, unknown>) => data(await this.http.requestJson(`${base}/shiip/public-api/v2/shipping-order/${path}`,
        { method: 'POST', headers, body: JSON.stringify(body), signal }));
      const available = await call('available-services', { shop_id: shopId, ...route(sender, input.sender.address, 'from', true), ...route(receiver, input.receiver.address, 'to', true) });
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
      // No reliable one-to-one mapping for aggregated surcharge/service columns: keep null.
      if (!('total' in fee) && !('service_fee' in fee)) throw new InvalidQuoteResponse();
      // Leadtime currently documents legacy addresses only. Missing/failed ETA must not discard a valid fee.
      if (sender.ghn && receiver.ghn && 'districtId' in sender.ghn && 'districtId' in receiver.ghn && !signal.aborted) {
        try {
          const eta = object(await call('leadtime', body));
          if (typeof eta.leadtime === 'number' && Number.isSafeInteger(eta.leadtime) && eta.leadtime > 0) {
            const date = new Date(eta.leadtime * 1000);
            if (Number.isFinite(date.getTime()) && date.getTime() > Date.now()) rate.etaExpectedAt = date.toISOString();
          }
        } catch { /* The fee response remains real; ETA was not supplied successfully. */ }
      }
      return result([rate]);
    } catch (error) { return failure(error, signal); }
  }
}
