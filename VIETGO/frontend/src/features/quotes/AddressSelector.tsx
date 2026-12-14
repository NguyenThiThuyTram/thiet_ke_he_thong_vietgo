import { useState } from 'react'
import { Input, Label, Select } from '@/components/ui'
import { catalogAddress, searchText, type AddressCatalog } from './address-catalog'

type Value = { provinceCode?: string; wardCode?: string }
export function AddressSelector({ side, catalog, value: suppliedValue, onChange, invalid }: {
  side: 'sender' | 'receiver'; catalog?: AddressCatalog; value: Value;
  onChange(value: { provinceCode: string; wardCode: string }): void; invalid?: boolean;
}) {
  const value = catalogAddress(catalog, suppliedValue.provinceCode, suppliedValue.wardCode)
  const selectedProvince = catalog?.provinces.find(p => p.code === value.provinceCode)
  const selectedWard = catalog?.wards.find(w => w.code === value.wardCode && w.provinceCode === value.provinceCode)
  const [modelOverride, setModel] = useState<'new' | 'legacy'>()
  const [districtOverride, setDistrict] = useState<string>()
  const model = modelOverride ?? selectedProvince?.model ?? 'new'
  const district = districtOverride ?? selectedWard?.districtCode ?? ''
  const [search, setSearch] = useState({ province: '', district: '', ward: '' })
  const match = (name: string, term: string) => searchText(name).includes(searchText(term))
  const provinces = catalog?.provinces.filter(p => p.model === model && (p.code === value.provinceCode || match(p.name, search.province))) ?? []
  const districts = catalog?.districts.filter(d => d.provinceCode === value.provinceCode && (d.code === district || match(d.name, search.district))) ?? []
  const wards = catalog?.wards.filter(w => w.provinceCode === value.provinceCode && (model === 'new' ? !w.districtCode : w.districtCode === district)
    && (w.code === value.wardCode || match(w.name, search.ward))) ?? []
  const changeProvince = (provinceCode: string) => { setDistrict(''); setSearch({ province: '', district: '', ward: '' }); onChange({ provinceCode, wardCode: '' }) }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3"><Label htmlFor={`${side}.model`}>Địa giới hành chính</Label><Select id={`${side}.model`} className="w-full max-w-full md:w-auto" value={model} onChange={e => {
      setModel(e.target.value as 'new' | 'legacy'); changeProvince('')
    }}><option value="new">Mới · Tỉnh/thành → Phường/xã</option><option value="legacy">Cũ · Tỉnh/thành → Quận/huyện → Phường/xã</option></Select></div>
    {!catalog && <p role="status" className="text-sm text-muted-foreground">Danh mục chưa sẵn sàng. Không nhập mã hãng thủ công; hãy tải lại danh mục.</p>}
    <div className={`grid gap-3 ${model === 'legacy' ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
      <div><Label htmlFor={`${side}.province`}>Tỉnh/thành *</Label><Input aria-label={`Tìm tỉnh/thành ${side === 'sender' ? 'gửi' : 'nhận'}`} placeholder="Tìm có dấu hoặc không dấu" value={search.province} onChange={e => setSearch({ ...search, province: e.target.value })}/>
        <Select id={`${side}.province`} value={selectedProvince?.code ?? ''} disabled={!catalog} aria-invalid={invalid} onChange={e => changeProvince(e.target.value)}><option value="">Chọn tỉnh/thành</option>{provinces.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}</Select></div>
      {model === 'legacy' && <div><Label htmlFor={`${side}.district`}>Quận/huyện *</Label><Input aria-label={`Tìm quận/huyện ${side === 'sender' ? 'gửi' : 'nhận'}`} placeholder="Tìm quận/huyện" value={search.district} onChange={e => setSearch({ ...search, district: e.target.value })}/>
        <Select id={`${side}.district`} value={district} disabled={!selectedProvince} onChange={e => { setDistrict(e.target.value); setSearch({ ...search, ward: '' }); onChange({ provinceCode: value.provinceCode ?? '', wardCode: '' }) }}><option value="">Chọn quận/huyện</option>{districts.map(d => <option key={d.code} value={d.code} disabled={d.unavailable}>{d.name}{d.unavailable ? ' · Hãng chưa cung cấp phường' : ''}</option>)}</Select></div>}
      <div><Label htmlFor={`${side}.ward`}>Phường/xã *</Label><Input aria-label={`Tìm phường/xã ${side === 'sender' ? 'gửi' : 'nhận'}`} placeholder="Tìm phường/xã" value={search.ward} onChange={e => setSearch({ ...search, ward: e.target.value })}/>
        <Select id={`${side}.ward`} value={selectedWard?.code ?? ''} disabled={!selectedProvince || model === 'legacy' && !district} aria-invalid={invalid} onChange={e => onChange({ provinceCode: value.provinceCode ?? '', wardCode: e.target.value })}><option value="">Chọn phường/xã</option>{wards.map(w => <option key={w.code} value={w.code} disabled={w.ghnUnavailable && !w.ghtkVerified}>{w.name}{w.ghnUnavailable ? ' · GHN chưa phục vụ theo danh mục' : ''}</option>)}</Select></div>
    </div>
    {selectedWard && <p className="text-xs text-muted-foreground">GHN: đã xác minh mã {catalog?.environment === 'PRODUCTION' ? 'Production' : 'Sandbox'} · GHTK: {selectedWard.ghtkVerified ? 'Có ánh xạ đã ghi nhận phản hồi hãng' : 'Chưa xác minh ánh xạ; vẫn có thể lấy báo giá GHN'}</p>}
    {invalid && <p role="alert" className="text-sm text-error-foreground">Vui lòng chọn đúng tỉnh/huyện/phường trong danh mục.</p>}
  </div>
}
