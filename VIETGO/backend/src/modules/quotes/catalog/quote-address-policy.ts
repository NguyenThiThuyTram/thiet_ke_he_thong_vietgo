import { Inject, Injectable } from '@nestjs/common';
import { EnvService } from '../../../config/env.service.js';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import { CarrierQuoteCatalog, locationKey } from '../../../integrations/carriers/quote-catalog.js';
import type { CarrierRateResult, NormalizedRateRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';

@Injectable()
export class QuoteAddressPolicy {
  constructor(@Inject(EnvService) private readonly env: EnvService,
    @Inject(CarrierQuoteCatalog) private readonly source = new CarrierQuoteCatalog(env)) {}
  private catalog() {
    if (!this.env.carrierQuoteCatalogPath) return;
    const index = this.source.index();
    return index.environment ? index : undefined;
  }
  validate(input: NormalizedRateRequest) {
    let catalog;
    try { catalog = this.catalog(); } catch { throw new ApiException(503, 'CARRIERS_UNAVAILABLE', 'Danh mục địa chỉ chưa sẵn sàng'); }
    if (!catalog) return;
    for (const side of ['sender', 'receiver'] as const) {
      if (!catalog.mappings.has(locationKey(input[side].provinceCode, input[side].wardCode))) {
        throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Tỉnh và phường không khớp danh mục đã xác minh');
      }
    }
  }
  preflight(carrier: 'GHN' | 'GHTK', input: NormalizedRateRequest): CarrierRateResult | undefined {
    const catalog = this.catalog(); if (!catalog) return;
    let code: string | undefined;
    const configured = carrier === 'GHN' ? !!(this.env.ghnToken && this.env.ghnShopId) : !!this.env.ghtkToken;
    const actual = carrier === 'GHN' ? this.env.ghnBaseUrl : this.env.ghtkBaseUrl;
    const expected = carrier === 'GHN' ? (catalog.environment === 'PRODUCTION' ? 'https://online-gateway.ghn.vn' : 'https://dev-online-gateway.ghn.vn')
      : catalog.ghtkEnvironment === 'SANDBOX' ? 'https://services-staging.ghtklab.com' : 'https://services.giaohangtietkiem.vn';
    if (!configured || actual !== expected) code = 'CARRIER_CONFIG_ERROR';
    else if (carrier === 'GHN' && input.parcel.weightGrams >= 20000) code = 'CARRIER_UNSUPPORTED_PARCEL';
    else if ([input.sender, input.receiver].some(contact => {
      const mapping = catalog.mappings.get(locationKey(contact.provinceCode, contact.wardCode));
      // GHTK uses the approved address resolver inside the existing adapter.
      // Hierarchy and environment checks remain here; unresolved detail is NOT a NO_SERVICE.
      return carrier === 'GHN' && !mapping?.ghn;
    })) code = 'CARRIER_MAPPING_MISSING';
    if (!code && carrier === 'GHN' && [input.sender, input.receiver].some(contact => {
      const alias = catalog.aliases.get(locationKey(contact.provinceCode, contact.wardCode));
      return catalog.unsupported.has(alias?.code ?? contact.wardCode);
    })) return { status: 'NO_SERVICE', rates: [], rawReference: null, errorCode: null };
    return code ? { status: 'FAILED', rates: [], rawReference: null, errorCode: code } : undefined;
  }
}
