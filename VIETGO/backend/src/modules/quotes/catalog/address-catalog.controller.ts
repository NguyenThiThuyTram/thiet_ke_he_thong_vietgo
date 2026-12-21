import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ApiException } from '../../../common/filters/api-exception.filter.js';
import { CarrierQuoteCatalog, locationKey } from '../../../integrations/carriers/quote-catalog.js';

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim();
}
function invalid(): never {
  throw new ApiException(400, 'VALIDATION_ERROR', 'Cấp hoặc mã địa chỉ không hợp lệ');
}

@Controller('address-catalog')
@Roles('USER')
export class AddressCatalogController {
  constructor(@Inject(CarrierQuoteCatalog) private readonly source: CarrierQuoteCatalog) {}

  @Get(':level')
  list(@Param('level') level: string, @Query() query: Record<string, string>) {
    let index;
    try { index = this.source.index(); } catch { /* Report no paths or internal codes. */ }
    if (!index?.environment || !index.wards.size) throw new ApiException(503, 'CARRIERS_UNAVAILABLE', 'Danh mục chưa sẵn sàng');
    const { environment, revision, provinces, districts, wards, byProvince, byParent, aliases } = index;
    if (Object.values(query).some(v => typeof v !== 'string' || v.length > 120)) invalid();
    if (query.revision && query.revision !== revision) throw new ApiException(409, 'CONFLICT', 'Danh mục đã thay đổi');
    const { model, provinceCode, districtCode, wardCode } = query;
    const term = fold(query.q ?? '');
    const matches = (item: { name: string }) => !term || fold(item.name).includes(term);
    if (level === 'provinces') {
      if ((model && model !== 'new' && model !== 'legacy') || provinceCode || districtCode || wardCode) invalid();
      return { revision, environment, provinces: [...provinces.values()].filter(p => (!model || p.model === model) && matches(p)) };
    }
    const alias = aliases.get(locationKey(provinceCode, wardCode));
    const province = provinces.get(alias?.provinceCode ?? provinceCode);
    if (!province || (model && province.model !== model)) invalid();
    if (level === 'districts') {
      if (province.model !== 'legacy' || districtCode || wardCode) invalid();
      return { revision, districts: (byProvince.get(province.code) ?? []).filter(matches) };
    }
    if (level !== 'wards') invalid();
    const selected = alias ?? wards.get(wardCode);
    if (wardCode && (!selected || selected.provinceCode !== province.code ||
      (districtCode && selected.districtCode !== districtCode))) invalid();
    const district = districtCode || selected?.districtCode;
    if (province.model === 'legacy' ? !district || districts.get(district)?.provinceCode !== province.code : district) invalid();
    return { revision, wards: (byParent.get(district || province.code) ?? []).filter(matches),
      ...(alias ? { alias: { provinceCode, wardCode, targetProvinceCode: alias.provinceCode, targetWardCode: alias.code } } : {}) };
  }
}
