import { Alert, Badge, Button, Card } from '@/components/ui'
import type { ReactNode } from 'react'
import { canSelect, formatMoney, rateDeadline, type BookingSelection, type QuoteInput, type QuoteResult } from './schema'
import { bookingLimit } from './booking-limits'
import { carrierStatusLabels, feeStatusLabels, quoteNotices } from './presentation'

export function QuoteComparison({ quote, input, now, pending, changed, outdated, onSelectRate }: {
  quote: QuoteResult; input: QuoteInput; now: number; pending: boolean; changed: boolean; outdated: boolean; onSelectRate?: (value: BookingSelection) => void;
}) {
  const reason = (code: string | null, status: QuoteResult['attempts'][number]['status']) => code === 'CARRIER_MAPPING_MISSING' ? 'Thiếu mapping địa chỉ đã xác minh'
    : code === 'CARRIER_CONFIG_ERROR' ? 'Lỗi cấu hình/xác thực môi trường'
      : code === 'CARRIER_ERROR' ? 'Lỗi API hãng; chưa đủ dữ liệu để phân loại lỗi xác thực'
      : code === 'CARRIER_UNSUPPORTED_PARCEL' ? 'GHN từ 20kg cần số đo/trọng lượng từng mặt hàng; contract hiện chưa hỗ trợ'
        : carrierStatusLabels[status]
  return <section aria-label="So sánh báo giá" className="min-w-0 max-w-full space-y-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-xl font-bold">4. So sánh đơn vị giao hàng</h2><p className="text-sm text-muted-foreground">Giá theo phản hồi hãng · VND</p></div>
    {changed && <Alert tone="warning" title="Thông tin gửi hàng đã thay đổi">Hãy lấy báo giá mới trước khi chọn dịch vụ.</Alert>}
    {outdated && <Alert tone="warning" title="Kết quả của lần báo giá trước">Giữ để đối chiếu. Kết quả này không được dùng cho yêu cầu mới, kể cả khi yêu cầu mới thất bại.</Alert>}
    {quoteNotices(quote, now, false).map(notice => <Alert key={notice.title} tone={notice.tone} title={notice.title}>{notice.message}</Alert>)}
    <div className="grid gap-3 xl:grid-cols-2">{quote.attempts.map(a => <Card key={a.carrier}><strong>{a.carrier}</strong><p className="mt-1 text-sm">{reason(a.errorCode, a.status)}{a.isMock ? ' · Mock / Demo' : ''}</p></Card>)}</div>
    <div className="max-w-full overflow-x-auto rounded-xl border border-border bg-background p-3 xl:p-0">
      <table className="block w-full min-w-0 text-left text-sm xl:table"><caption className="sr-only">Bảng báo giá GHN và GHTK</caption>
        <thead className="hidden bg-muted/50 xl:table-header-group"><tr>{['Hãng / dịch vụ', 'ETA', 'Phí vận chuyển', 'Phí khai giá', 'Phụ phí / dịch vụ', 'Tổng phí', 'Trạng thái / chọn'].map(label => <th key={label} className="px-3 py-4 font-medium">{label}</th>)}</tr></thead>
        <tbody className="grid grid-cols-1 gap-4 xl:table-row-group">{quote.rates.map(rate => {
          const valid = canSelect(rate, now), limit = bookingLimit(rate.carrier), mock = quote.attempts.some(a => a.carrier === rate.carrier && a.isMock)
          const eta = rate.etaExpectedAt ? new Date(rate.etaExpectedAt).toLocaleString('vi-VN') : rate.etaMinDays !== null && rate.etaMaxDays !== null ? `${rate.etaMinDays}–${rate.etaMaxDays} ngày` : 'Chưa có dữ liệu ETA'
          const cell = (label: string, value: ReactNode) => <td className="block min-w-0 px-3 py-2 align-top xl:table-cell xl:py-5"><span className="mr-2 text-muted-foreground xl:hidden">{label}:</span>{value}</td>
          return <tr key={rate.id} className="grid min-w-0 grid-cols-1 rounded-xl border border-border bg-background p-2 xl:table-row xl:rounded-none xl:border-x-0 xl:border-t-0 xl:p-0">
            <td className="px-3 py-3 align-top xl:py-5"><h3 className="font-semibold">{rate.carrier} · {rate.serviceName}</h3>{mock && <Badge>Mock / Demo</Badge>}<p className="mt-2 text-xs text-muted-foreground">Hiệu lực đến {new Date(rateDeadline(rate)).toLocaleString('vi-VN')}</p></td>
            {cell('ETA', eta)}{cell('Phí vận chuyển', formatMoney(rate.shippingFee))}
            {cell('Phí khai giá', rate.carrier === 'GHTK' ? formatMoney(rate.serviceFee) : 'Chưa có dữ liệu')}
            {cell('Phụ phí / dịch vụ', <><p>Phụ phí: {formatMoney(rate.surchargeFee)}</p>{rate.carrier !== 'GHTK' && <p>Dịch vụ: {formatMoney(rate.serviceFee)}</p>}</>)}
            {cell('Tổng phí', <><strong className="text-base text-primary">{formatMoney(rate.totalFee)}</strong><p className="mt-1 text-xs text-muted-foreground">{feeStatusLabels[rate.feeDataStatus]}</p></>)}
            <td className="px-3 py-3 align-top xl:max-w-56 xl:py-5"><p className="mb-2">{valid ? 'Khả dụng' : now >= rateDeadline(rate) ? 'Báo giá hết hạn — hãy lấy báo giá mới' : 'Dịch vụ không khả dụng hoặc thiếu phí cần thiết'}</p>
              <p className="mb-3 text-xs text-muted-foreground" role="note">{limit}</p>
              <Button type="button" disabled={!!limit || !valid || changed || outdated || pending || !onSelectRate} onClick={() => {
                if (!limit && canSelect(rate) && !changed && !outdated) onSelectRate?.({ quoteId: quote.id, rateId: rate.id, rate, input, isMock: mock, result: quote })
              }}>{rate.carrier === 'GHTK' ? 'Chỉ báo giá' : 'Chờ xác minh Sandbox'}</Button></td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">Phí thiếu giữ nguyên “Chưa có dữ liệu”. Tổng phí là số hãng trả về, không cộng lại phụ phí. GHN có thể tính theo kích thước; API phí GHTK không có cùng bộ tham số kích thước/COD/người trả. Chưa gắn nhãn rẻ nhất khi chưa xác minh cùng cơ sở tính phí. ETA chỉ hiển thị khi hãng cung cấp.</p>
  </section>
}
