import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { AddressDisplay, ShipmentStatusBadge } from '@/components/domain'
import { Badge, Card } from '@/components/ui'
import { formatInteger, formatMoney, missing } from './shipment-display'
import type { ContactAddress, Parcel, Rate, ShipmentStatus } from './shipment.types'

export function TransportStatus({ status }: { status: ShipmentStatus | null }) {
  return status ? <ShipmentStatusBadge status={status} /> : <Badge>{missing}</Badge>
}

export function FieldList({ fields }: { fields: { label: string; value: ReactNode }[] }) {
  return <dl className="divide-y divide-border text-sm">
    {fields.map(({ label, value }) => <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 max-w-full break-words font-medium">{value ?? missing}</dd>
    </div>)}
  </dl>
}

export function SectionTitle({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return <h2 className="mb-3 flex items-center gap-2.5 text-base font-semibold">
    {Icon && <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon size={17} aria-hidden="true" /></span>}
    {children}
  </h2>
}

export function FeeFields({ rate, totalLabel = 'Tổng phí báo giá' }: { rate: Rate; totalLabel?: string }) {
  return <FieldList fields={[
    { label: 'Cước vận chuyển', value: formatMoney(rate.shippingFee) },
    { label: 'Phụ phí', value: formatMoney(rate.surchargeFee) },
    { label: 'Phí dịch vụ', value: formatMoney(rate.serviceFee) },
    { label: totalLabel, value: <strong className="text-accent-foreground tabular-nums">{formatMoney(rate.totalFee)}</strong> },
  ]} />
}

export function ShipmentAddresses({ sender, receiver, localities }: {
  sender: ContactAddress; receiver: ContactAddress; localities?: { sender?: string; receiver?: string }
}) {
  return <div className="grid gap-3 @2xl:grid-cols-2">
    {([['Người gửi', sender, localities?.sender], ['Người nhận', receiver, localities?.receiver]] as const).map(([label, address, locality]) => <div key={label} className="grid min-w-0 grid-rows-[1fr_auto] [overflow-wrap:anywhere]">
      <AddressDisplay title={label} name={address.name} phone={address.phone} address={address.address} />
      {locality && <p className="px-3 pt-2 text-xs leading-5 text-muted-foreground">{locality}</p>}
      {!localities && <p className="px-3 pt-2 text-xs leading-5 text-muted-foreground">Mã tỉnh/thành {address.provinceCode} · Mã phường/xã {address.wardCode}</p>}
    </div>)}
  </div>
}

export function ParcelCard({ parcel }: { parcel: Parcel }) {
  const dimensions = parcel.lengthCm == null && parcel.widthCm == null && parcel.heightCm == null
    ? missing
    : `Dài ${parcel.lengthCm ?? missing} · Rộng ${parcel.widthCm ?? missing} · Cao ${parcel.heightCm ?? missing} (cm)`

  return <Card className="min-w-0">
    <SectionTitle>Thông tin kiện hàng</SectionTitle>
    <FieldList fields={[
      { label: 'Mô tả', value: parcel.description },
      { label: 'Khối lượng', value: `${formatInteger.format(parcel.weightGrams)} g` },
      { label: 'Kích thước', value: dimensions },
      { label: 'Giá trị khai báo', value: formatMoney(parcel.declaredValue) },
    ]} />
    <h3 className="mb-2 mt-3 text-sm font-semibold">Hàng hóa</h3>
    {parcel.items?.length ? <ul className="divide-y divide-border rounded-lg bg-muted px-3">
      {parcel.items.map((item, index) => <li key={`${item.code ?? item.name}-${index}`} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm [overflow-wrap:anywhere]">
        <div className="min-w-0"><p className="font-medium">{item.name} × {item.quantity}</p><p className="text-xs text-muted-foreground">Mã hàng {item.code ?? missing}</p></div>
        <p className="text-xs text-muted-foreground">Đơn giá {formatMoney(item.price)}</p>
      </li>)}
    </ul> : <p className="text-sm text-muted-foreground">{missing}</p>}
  </Card>
}
