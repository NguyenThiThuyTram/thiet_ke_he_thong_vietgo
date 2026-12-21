import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { AddressDisplay, ShipmentStatusBadge } from '@/components/domain'
import { Badge, Card } from '@/components/ui'
import { ghnFeeLabels, type GhnFeeBreakdown, type GhnOrderFees } from './ghn-fees'
import { bookingIssue, confirmedFeeDisplay, formatFeeMoney, formatInteger, formatMoney, missing, quoteFeeDisplay } from './shipment-display'
import type { BookingAttemptSummary, CarrierCode, ContactAddress, Money, Parcel, Rate, ShipmentDetail, ShipmentStatus } from './shipment.types'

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

export function BookingIssueDetails({ carrier, errorCode, apiDiagnostic }: {
  carrier: CarrierCode
  errorCode?: BookingAttemptSummary['errorCode']
  apiDiagnostic?: BookingAttemptSummary['apiDiagnostic']
}) {
  const issue = bookingIssue(carrier, errorCode)
  if (!issue) return null
  const status = (code: unknown) => typeof code === 'number' && Number.isInteger(code) && code >= 100 && code <= 599 ? code : null
  const httpStatus = status(apiDiagnostic?.httpStatus)
  const responseCode = status(apiDiagnostic?.responseCode)
  return <div className="mt-1 space-y-1">
    <p>{issue.reason}</p>
    <p>Nguồn lỗi {issue.source} · Mã lỗi <code>{issue.code}</code>
      {httpStatus !== null && <> · HTTP {httpStatus}</>}
      {responseCode !== null && responseCode !== httpStatus && <> · Mã phản hồi {responseCode}</>}
    </p>
  </div>
}

export function SectionTitle({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return <h2 className="mb-3 flex items-center gap-2.5 text-base font-semibold">
    {Icon && <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon size={17} aria-hidden="true" /></span>}
    {children}
  </h2>
}

function moneyFields(lines: [string, Money | null, boolean?][]) {
  return lines.flatMap(([label, amount, total]) => {
    if (amount === null) return []
    const value = formatFeeMoney(amount)
    return [{ label, value: total ? <strong className="text-accent-foreground tabular-nums">{value}</strong> : value }]
  })
}

export function GhnFeeDetails({ breakdown, confirmed = false }: { breakdown: GhnFeeBreakdown; confirmed?: boolean }) {
  const fields = moneyFields((Object.keys(ghnFeeLabels) as (keyof GhnFeeBreakdown)[])
    .map(key => [ghnFeeLabels[key], breakdown[key] ?? null]))
  return fields.length > 0 && <details className="py-2 text-sm">
    <summary className="cursor-pointer font-medium">{confirmed ? 'Phụ phí GHN tra cứu' : 'Phụ phí GHN'}</summary>
    <FieldList fields={fields} />
  </details>
}

export function FeeFields({ rate }: { rate: Rate }) {
  const fees = quoteFeeDisplay(rate)
  return <>
    <FieldList fields={moneyFields([
      [`Cước vận chuyển ${rate.carrier}`, fees.shippingFee],
      ['Phí khai giá', fees.insurance],
      ['Phụ phí', fees.surcharge],
    ])} />
    {fees.breakdown && <GhnFeeDetails breakdown={fees.breakdown} />}
    <FieldList fields={moneyFields([
      [`Tổng cước ${rate.carrier}`, fees.totalFee],
      ['Phí dịch vụ VietGo', fees.vietGoFee],
      ['Tổng chi phí dự kiến', fees.estimatedTotal, true],
    ])} />
  </>
}

export function ConfirmedFeeFields({ shipment, orderFees }: { shipment: ShipmentDetail; orderFees?: GhnOrderFees }) {
  const fees = confirmedFeeDisplay(shipment, orderFees)
  return <>
    {fees.shippingFee !== null && <FieldList fields={moneyFields([[`Cước vận chuyển ${shipment.carrier}`, fees.shippingFee]])} />}
    {fees.breakdown && <GhnFeeDetails breakdown={fees.breakdown} confirmed />}
    <FieldList fields={moneyFields([
      [`Tổng cước ${shipment.carrier} đã xác nhận`, fees.totalFee],
      ['Phí dịch vụ VietGo', fees.vietGoFee],
      ['Tổng chi phí sau tạo đơn', fees.confirmedTotal, true],
    ])} />
  </>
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
  const dimensions = ([['Dài', parcel.lengthCm], ['Rộng', parcel.widthCm], ['Cao', parcel.heightCm]] as const)
    .filter(([, size]) => size != null)
    .map(([label, size]) => `${label} ${size}`)
    .join(' · ')

  return <Card className="min-w-0">
    <SectionTitle>Thông tin kiện hàng</SectionTitle>
    <FieldList fields={[
      ...(parcel.description?.trim() ? [{ label: 'Mô tả', value: parcel.description }] : []),
      { label: 'Khối lượng', value: `${formatInteger.format(parcel.weightGrams)} g` },
      ...(dimensions ? [{ label: 'Kích thước', value: `${dimensions} (cm)` }] : []),
      ...(parcel.declaredValue != null ? [{ label: 'Giá trị khai báo', value: formatMoney(parcel.declaredValue) }] : []),
    ]} />
    {Boolean(parcel.items?.length) && <>
      <h3 className="mb-2 mt-3 text-sm font-semibold">Hàng hóa</h3>
      <ul className="divide-y divide-border rounded-lg bg-muted px-3">
        {parcel.items?.map((item, index) => <li key={`${item.code ?? item.name}-${index}`} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm [overflow-wrap:anywhere]">
          <div className="min-w-0">
            <p className="font-medium">{item.name} × {item.quantity}</p>
            {item.code?.trim() && <p className="text-xs text-muted-foreground">Mã hàng {item.code}</p>}
          </div>
          {item.price != null && <p className="text-xs text-muted-foreground">Đơn giá {formatMoney(item.price)}</p>}
        </li>)}
      </ul>
    </>}
  </Card>
}
