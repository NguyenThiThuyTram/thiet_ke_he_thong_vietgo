import { Alert, Badge, Button } from '@/components/ui'
import type { ReactNode } from 'react'
import { canSelect, formatMoney, rateDeadline, type BookingSelection, type QuoteInput, type QuoteResult } from './schema'
import { bookingLimit, bookingRateIssue } from './booking-limits'
import { attemptMessage, feeStatusLabels, ghnEstimatedChargeableGrams } from './presentation'

export function QuoteComparison({ quote, input, now, pending, changed, outdated, failed, onSelectRate }: {
  quote?: QuoteResult; input?: QuoteInput; now: number; pending: boolean; changed: boolean; outdated: boolean; failed?: boolean; onSelectRate?: (value: BookingSelection) => void;
}) {
  const money = (value: string | null) => value === null ? '—' : formatMoney(value)
  const chargeable = input ? ghnEstimatedChargeableGrams(input.parcel) : null
  const cell = (label: string, value: ReactNode) => <td className="block min-w-0 px-3 py-2 align-top xl:table-cell xl:py-5"><span className="mr-2 text-muted-foreground xl:hidden">{label}:</span>{value}</td>
  return <section aria-label="So sánh báo giá" className="min-w-0 max-w-full space-y-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-xl font-bold">4. So sánh đơn vị giao hàng</h2><p className="text-sm text-muted-foreground">Đơn vị: VND</p></div>
    {changed && <Alert tone="warning" title="Thông tin gửi hàng đã thay đổi">Hãy lấy báo giá mới.</Alert>}
    {outdated && <Alert tone="warning" title="Kết quả của lần báo giá trước">Vui lòng lấy lại giá trước khi sử dụng.</Alert>}
    <div className="max-w-full overflow-x-auto rounded-xl border border-border bg-background p-3 xl:p-0">
      <table className="block w-full min-w-0 text-left text-sm xl:table"><caption className="sr-only">Bảng báo giá GHN và GHTK</caption>
        <thead className="hidden bg-muted/50 xl:table-header-group"><tr>{['Hãng / dịch vụ', 'Dự kiến giao', 'Phí vận chuyển', 'Phí khai giá', 'Phụ phí', 'Tổng phí', 'Trạng thái'].map(label => <th key={label} className="px-3 py-4 font-medium">{label}</th>)}</tr></thead>
        <tbody className="grid grid-cols-1 gap-4 xl:table-row-group">{(['GHN', 'GHTK'] as const).flatMap(carrier => {
          const attempt = quote?.attempts.find(a => a.carrier === carrier)
          const rates = quote?.rates.filter(rate => rate.carrier === carrier) ?? []
          return (rates.length ? rates : [null]).map((rate, index) => {
            const valid = rate ? canSelect(rate, now) : false
            const limit = bookingLimit(carrier)
            const issue = rate && quote && input ? bookingRateIssue(rate, quote, input, now) : undefined
            const expired = rate ? now >= rateDeadline(rate) : false
            const eta = rate?.etaExpectedAt ? new Date(rate.etaExpectedAt).toLocaleString('vi-VN') : rate && rate.etaMinDays !== null && rate.etaMaxDays !== null ? `${rate.etaMinDays}–${rate.etaMaxDays} ngày` : '—'
            const status = pending ? 'Đang lấy báo giá…' : changed || outdated ? 'Cần lấy báo giá mới' : expired ? 'Báo giá đã hết hạn.'
              : rate ? valid ? 'Đã có báo giá' : 'Báo giá chưa khả dụng' : failed ? 'Chưa lấy được giá. Vui lòng thử lại.' : attemptMessage(attempt)
            return <tr key={rate?.id ?? `${carrier}-${index}`} data-carrier={carrier} className="grid min-w-0 grid-cols-1 rounded-xl border border-border bg-background p-2 xl:table-row xl:rounded-none xl:border-x-0 xl:border-t-0 xl:p-0">
              <td className="px-3 py-3 align-top xl:py-5"><h3 className="font-semibold">{carrier}{rate ? ` · ${rate.serviceName}` : ''}</h3>{attempt?.isMock && <Badge>Mock / Demo</Badge>}
                {rate && <p className="mt-2 text-xs text-muted-foreground">Hiệu lực đến {new Date(rateDeadline(rate)).toLocaleTimeString('vi-VN')}</p>}</td>
              {cell('Dự kiến giao', eta)}{cell('Phí vận chuyển', rate ? money(rate.shippingFee) : '—')}
              {cell('Phí khai giá', rate && carrier === 'GHTK' ? money(rate.serviceFee) : '—')}
              {cell('Phụ phí', rate ? money(rate.surchargeFee) : '—')}
              {cell('Tổng phí', <strong className="whitespace-nowrap text-base tabular-nums text-primary">{rate ? money(rate.totalFee) : '—'}</strong>)}
              <td className="px-3 py-3 align-top xl:max-w-48 xl:py-5"><p role="status">{status}</p>
                {rate && quote && input && !limit && onSelectRate && <>
                  {issue && valid && !changed && !outdated && !pending && <p className="mt-1 text-xs text-muted-foreground">{issue}</p>}
                  <Button type="button" className="mt-3" disabled={Boolean(issue) || changed || outdated || pending} onClick={() => {
                    if (!bookingRateIssue(rate, quote, input) && !changed && !outdated && !pending) onSelectRate({ quoteId: quote.id, rateId: rate.id, rate, input, isMock: false, result: quote })
                  }}>Chọn dịch vụ</Button>
                </>}</td>
            </tr>
          })
        })}</tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">{bookingLimit('GHN') ? 'Hiện chỉ hỗ trợ so sánh cước.' : 'GHTK chỉ hỗ trợ báo giá. Có thể tạo vận đơn với báo giá GHN Sandbox đủ điều kiện.'}</p>
    <details className="text-sm text-muted-foreground"><summary className="cursor-pointer">Chi tiết giá</summary><div className="mt-2 space-y-2">
      <p>Tổng phí theo phản hồi hãng. Dấu “—” là khoản phí hoặc thời gian hãng chưa cung cấp.</p>
      <p>GHN có thể tính theo kích thước kiện. Báo giá GHTK hiện chưa phản ánh cùng bộ thông tin kích thước, COD và người trả phí.</p>
      {chargeable !== null && <p>Khối lượng tính cước GHN tham khảo: {chargeable.toLocaleString('vi-VN')} g. <a href="https://ghn.vn/blogs/thong-tin-giao-hang/cach-tinh-khoi-luong-hang-hoa" target="_blank" rel="noreferrer" className="underline">Cách quy đổi</a>. Cước cuối theo phản hồi hãng.</p>}
      {quote?.rates.map(rate => <p key={rate.id}>{rate.carrier}: {feeStatusLabels[rate.feeDataStatus]}{rate.carrier === 'GHN' && rate.serviceFee !== null ? ` · Phí dịch vụ: ${money(rate.serviceFee)}` : ''}</p>)}
    </div></details>
  </section>
}
