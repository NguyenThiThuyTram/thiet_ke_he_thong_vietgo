import { Inject, Injectable } from '@nestjs/common';
import { readFileSync, statSync } from 'node:fs';
import { EnvService } from '../../../config/env.service.js';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import { validateCatalog } from '../../../integrations/carriers/quote-catalog.js';
import type { CarrierRateResult, NormalizedRateRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import { validateSnapshot, type NationwideCatalog } from './catalog-model.js';

@Injectable()
export class QuoteAddressPolicy {
  private cached?: { path: string; modified: number; catalog: NationwideCatalog };
  constructor(@Inject(EnvService) private readonly env: EnvService) {}
  private catalog(): NationwideCatalog | undefined {
    const path = this.env.carrierQuoteCatalogPath;
    if (!path) return undefined;
    const modified = statSync(path).mtimeMs;
    if (this.cached?.path === path && this.cached.modified === modified) return this.cached.catalog;
    const value = JSON.parse(readFileSync(path, 'utf8')) as NationwideCatalog;
    if (!value.nationwide) return undefined; // Existing team catalogues retain their established behaviour.
    validateCatalog(value); validateSnapshot(value.nationwide);
    this.cached = { path, modified, catalog: value }; return value;
  }
  validate(input: NormalizedRateRequest) {
    let catalog: NationwideCatalog | undefined;
    try { catalog = this.catalog(); } catch { throw new ApiException(503, 'CARRIERS_UNAVAILABLE', 'Danh mục địa chỉ chưa sẵn sàng'); }
    if (!catalog) return;
    for (const side of ['sender', 'receiver'] as const) {
      if (!catalog.addresses.some(a => a.provinceCode === input[side].provinceCode && a.wardCode === input[side].wardCode)) {
        throw new ApiException(422, 'BUSINESS_RULE_VIOLATION', 'Tỉnh và phường không khớp danh mục đã xác minh');
      }
    }
  }
  preflight(carrier: 'GHN' | 'GHTK', input: NormalizedRateRequest): CarrierRateResult | undefined {
    const catalog = this.catalog(); if (!catalog) return;
    let code: string | undefined;
    const configured = carrier === 'GHN' ? !!(this.env.ghnToken && this.env.ghnShopId) : !!this.env.ghtkToken;
    const actual = carrier === 'GHN' ? this.env.ghnBaseUrl : this.env.ghtkBaseUrl;
    const environment = catalog.nationwide.carrierEnvironments?.[carrier] ?? catalog.nationwide.environment;
    const expected = carrier === 'GHN' ? (environment === 'PRODUCTION' ? 'https://online-gateway.ghn.vn' : 'https://dev-online-gateway.ghn.vn')
      : environment === 'PRODUCTION' ? 'https://services.giaohangtietkiem.vn' : 'https://services-staging.ghtklab.com';
    if (!configured || actual !== expected) code = 'CARRIER_CONFIG_ERROR';
    else if (carrier === 'GHN' && input.parcel.weightGrams >= 20000) code = 'CARRIER_UNSUPPORTED_PARCEL';
    else if ([input.sender, input.receiver].some(contact => {
      const mapping = catalog.addresses.find(a => a.provinceCode === contact.provinceCode && a.wardCode === contact.wardCode);
      // GHTK uses the approved address resolver inside the existing adapter.
      // Hierarchy and environment checks remain here; unresolved detail is NOT a NO_SERVICE.
      return carrier === 'GHN' && !mapping?.ghn;
    })) code = 'CARRIER_MAPPING_MISSING';
    if (!code && carrier === 'GHN' && [input.sender, input.receiver].some(contact => {
      const alias = catalog.nationwide.aliases?.find(a => a.provinceCode === contact.provinceCode && a.wardCode === contact.wardCode);
      return catalog.nationwide.wards.find(w => w.code === (alias?.targetWardCode ?? contact.wardCode) && w.provinceCode === (alias?.targetProvinceCode ?? contact.provinceCode))?.supportType === 0;
    })) return { status: 'NO_SERVICE', rates: [], rawReference: null, errorCode: null };
    return code ? { status: 'FAILED', rates: [], rawReference: null, errorCode: code } : undefined;
  }
}
