import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { Input, Label, Select } from '@/components/ui'
import { catalogAddress, searchText, type AddressCatalog } from './address-catalog'

type Option = { value: string; label: string; disabled?: boolean }

function SearchableSelect({
  id,
  label,
  placeholder,
  options,
  value,
  disabled,
  invalid,
  onChange,
}: {
  id: string
  label: string
  placeholder: string
  options: Option[]
  value: string
  disabled?: boolean
  invalid?: boolean
  onChange(value: string): void
}) {
  const listId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const selected = options.find(o => o.value === value)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
        setEditing(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const term = editing ? searchText(query) : ''
  const filtered = options.filter(o => !term || searchText(o.label).includes(term))
  const displayValue = editing ? query : (selected?.label ?? '')

  return (
    <div ref={containerRef} className="relative">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative mt-1.5">
        <Input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={invalid}
          disabled={disabled}
          placeholder={placeholder}
          value={displayValue}
          className="pr-14"
          onFocus={() => {
            if (disabled) return
            setOpen(true)
            setEditing(true)
            setQuery('')
          }}
          onClick={() => {
            if (disabled) return
            setOpen(true)
          }}
          onChange={event => {
            const next = event.target.value
            const exact = options.find(o => !o.disabled && o.value === next)
            if (exact) {
              onChange(exact.value)
              setOpen(false)
              setEditing(false)
              setQuery('')
              return
            }
            setEditing(true)
            setQuery(next)
            setOpen(true)
          }}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              setOpen(false)
              setEditing(false)
              setQuery('')
            }
          }}
        />
        <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              aria-label={`Xóa ${label}`}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => {
                onChange('')
                setQuery('')
                setEditing(false)
                setOpen(true)
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label={`Mở danh sách ${label}`}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            onClick={() => {
              if (disabled) return
              setOpen(prev => !prev)
            }}
          >
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      {open && !disabled && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">Không tìm thấy kết quả phù hợp</li>
          ) : (
            filtered.map(option => (
              <li key={option.value} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  disabled={option.disabled}
                  className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    option.value === value
                      ? 'bg-accent font-semibold text-accent-foreground'
                      : 'text-foreground hover:bg-muted'
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                  onClick={() => {
                    onChange(option.value)
                    setOpen(false)
                    setEditing(false)
                    setQuery('')
                  }}
                >
                  {option.label}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

type Value = { provinceCode?: string; wardCode?: string }

export function AddressSelector({
  side,
  catalog,
  value: suppliedValue,
  onDistrictChange,
  loading,
  onChange,
  invalid,
}: {
  side: 'sender' | 'receiver'
  catalog?: AddressCatalog
  value: Value
  loading?: boolean
  onDistrictChange?(code: string): void
  onChange(value: { provinceCode: string; wardCode: string }): void
  invalid?: boolean
}) {
  const value = catalogAddress(catalog, suppliedValue.provinceCode, suppliedValue.wardCode)
  const selectedProvince = catalog?.provinces.find(p => p.code === value.provinceCode)
  const selectedWard = catalog?.wards.find(w => w.code === value.wardCode && w.provinceCode === value.provinceCode)
  const [modelOverride, setModel] = useState<'new' | 'legacy'>()
  const [districtOverride, setDistrict] = useState<string>()
  const model = modelOverride ?? selectedProvince?.model ?? 'new'
  const district = districtOverride ?? selectedWard?.districtCode ?? ''

  const provinces = catalog?.provinces.filter(p => p.model === model) ?? []
  const districts = catalog?.districts.filter(d => d.provinceCode === value.provinceCode) ?? []
  const wards = catalog?.wards.filter(w =>
    w.provinceCode === value.provinceCode && (model === 'new' ? !w.districtCode : w.districtCode === district),
  ) ?? []

  const changeProvince = (provinceCode: string) => {
    setDistrict('')
    onDistrictChange?.('')
    onChange({ provinceCode, wardCode: '' })
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor={`${side}.model`}>Địa giới hành chính</Label>
        <Select
          id={`${side}.model`}
          className="w-full max-w-full md:w-auto"
          value={model}
          onChange={e => {
            setModel(e.target.value as 'new' | 'legacy')
            changeProvince('')
          }}
        >
          <option value="new">Mới · Tỉnh/thành → Phường/xã</option>
          <option value="legacy">Cũ · Tỉnh/thành → Quận/huyện → Phường/xã</option>
        </Select>
      </div>
      {!catalog && <p role="status" className="text-sm text-muted-foreground">Đang tải danh mục địa chỉ…</p>}
      <div className={`grid gap-3 ${model === 'legacy' ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
        <SearchableSelect
          id={`${side}.province`}
          label="Tỉnh/thành *"
          placeholder="Tìm & chọn tỉnh/thành (có dấu hoặc không dấu)"
          disabled={!catalog}
          invalid={invalid}
          value={selectedProvince?.code ?? ''}
          options={provinces.map(p => ({ value: p.code, label: p.name }))}
          onChange={changeProvince}
        />
        {model === 'legacy' && (
          <SearchableSelect
            id={`${side}.district`}
            label="Quận/huyện *"
            placeholder="Tìm & chọn quận/huyện"
            disabled={!selectedProvince || loading}
            value={district}
            options={districts.map(d => ({
              value: d.code,
              label: d.unavailable ? `${d.name} · Hãng chưa cung cấp phường` : d.name,
              disabled: d.unavailable,
            }))}
            onChange={nextDistrict => {
              setDistrict(nextDistrict)
              onDistrictChange?.(nextDistrict)
              onChange({ provinceCode: value.provinceCode ?? '', wardCode: '' })
            }}
          />
        )}
        <SearchableSelect
          id={`${side}.ward`}
          label="Phường/xã *"
          placeholder="Tìm & chọn phường/xã"
          disabled={loading || !selectedProvince || (model === 'legacy' && !district)}
          invalid={invalid}
          value={selectedWard?.code ?? ''}
          options={wards.map(w => ({
            value: w.code,
            label: w.ghnUnavailable ? `${w.name} · Cần kiểm tra dịch vụ GHN khi báo giá` : w.name,
          }))}
          onChange={wardCode => onChange({ provinceCode: value.provinceCode ?? '', wardCode })}
        />
      </div>
      {invalid && <p role="alert" className="text-sm text-error-foreground">Vui lòng chọn đúng tỉnh/huyện/phường trong danh mục.</p>}
    </div>
  )
}
