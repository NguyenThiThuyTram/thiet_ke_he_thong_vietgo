import { useEffect, useState } from 'react'
import { useFieldArray, useForm, useWatch, type FieldPath } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Badge, Button, Card, Input, Label, Select, Spinner } from '@/components/ui'
import { env } from '@/config/env'
import { ApiError } from '@/services/api-client'
import { canSelect, formatMoney, inputFingerprint, quoteInputSchema, type BookingSelection, type QuoteInput, type QuoteResult } from './schema'
import { useCreateQuote } from './useQuotes'
import { carrierStatusLabels, feeStatusLabels, quoteNotices } from './presentation'
import { acceptanceBookingLimit } from './booking-limits'

const emptyContact = { name: '', phone: '', address: '', provinceCode: '', wardCode: '' }
export type QuoteAddressOption = { provinceCode: string; wardCode: string; provinceName: string; wardName: string }
export function QuotesPage({ initialInput, onSelectRate, onInvalidateSelection, addresses, save }: {
  initialInput?: QuoteInput; onSelectRate?: (selection: BookingSelection) => void; onInvalidateSelection?: () => void;
  addresses?: QuoteAddressOption[]; save?: { title: string; button: string; submit(input: QuoteInput): Promise<void> };
}) {
  const form = useForm<QuoteInput>({ resolver: zodResolver(quoteInputSchema), defaultValues: initialInput ?? {
    sender: { ...emptyContact }, receiver: { ...emptyContact }, parcel: { weightGrams: 500, description: '', items: [] }, payer: 'SHOP', codAmount: '0',
  } })
  const items = useFieldArray({ control: form.control, name: 'parcel.items' })
  const currentInput = useWatch({ control: form.control })
  const mutation = useCreateQuote()
  const saveMutation = useMutation({ mutationFn: async (input: QuoteInput) => { await save?.submit(input) } })
  const pending = mutation.isPending || saveMutation.isPending
  const [result, setResult] = useState<{ quote: QuoteResult; input: QuoteInput }>()
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [])
  const errors = form.formState.errors
  const field = (name: FieldPath<QuoteInput>, label: string, type = 'text', optional = false) => {
    const error = form.getFieldState(name, form.formState).error
    return <div key={name}><Label htmlFor={name}>{label} {optional ? '(tùy chọn)' : '*'}</Label><Input id={name} type={type}
      step={type === 'number' ? 'any' : undefined} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined}
      {...form.register(name, { setValueAs: (v: unknown) => optional && (v === '' || v == null) ? null : type === 'number' ? Number(v) : v })} />
      {error && <p id={`${name}-error`} className="text-sm text-error-foreground">{error.message}</p>}</div>
  }
  const submit = form.handleSubmit(async input => {
    setResult(undefined)
    try {
      if (save) await saveMutation.mutateAsync(input)
      else {
        const quote = await mutation.mutateAsync(input)
        setResult({ quote, input: structuredClone(input) })
      }
    }
    catch (error) {
      if (error instanceof ApiError) {
        const body = error.details as { error?: { details?: { field: string; reason: string }[] } } | undefined
        body?.error?.details?.forEach(detail => {
          if (detail.field.split('.').every(part => !['__proto__', 'prototype', 'constructor'].includes(part))) form.setError(detail.field as FieldPath<QuoteInput>, { message: detail.reason })
        })
      }
    }
  })
  const changed = result ? inputFingerprint(currentInput) !== inputFingerprint(result.input) : false
  useEffect(() => { if (changed) onInvalidateSelection?.() }, [changed, onInvalidateSelection])
  const quote = result?.quote
  const acceptance = import.meta.env.VITE_QUOTES_ACCEPTANCE_MODE === '1' && !env.carrierDemo
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold">{save?.title ?? 'Tạo vận đơn · Tra cứu cước'}</h1>
      <p className="text-muted-foreground">{save ? 'Trường * là bắt buộc.' : 'Nhập thông tin gửi hàng, so sánh GHN và GHTK. Trường * là bắt buộc.'}</p></div>
    {env.apiMode === 'mock' && <Alert title="Mock / Demo">Dữ liệu mô phỏng để kiểm tra giao diện, không phải giá carrier thật.</Alert>}
    {acceptance && <Alert title="Phạm vi nghiệm thu · Báo giá Production / vận đơn GHN Sandbox">So sánh giá thật của GHN và GHTK. GHTK chỉ báo giá. Không dùng rate Production để tạo vận đơn Sandbox; bước chuyển tiếp đang chờ nhóm tích hợp xác minh và phê duyệt.</Alert>}
    <form onSubmit={event => { onInvalidateSelection?.(); void submit(event) }} className="space-y-5" noValidate>
      <fieldset disabled={pending} className="space-y-5">
        <div className="grid gap-5 md:grid-cols-2">{(['sender', 'receiver'] as const).map(side => <Card key={side}><h2 className="mb-4 font-semibold">{side === 'sender' ? 'Người gửi' : 'Người nhận'}</h2><div className="grid gap-3">
          {field(`${side}.name`, 'Họ tên')}{field(`${side}.phone`, 'Điện thoại')}{field(`${side}.address`, 'Địa chỉ')}
          {addresses?.length ? <div><Label htmlFor={`${side}.area`}>Tỉnh/thành · Phường/xã *</Label><Select id={`${side}.area`}
            value={JSON.stringify([currentInput[side]?.provinceCode ?? '', currentInput[side]?.wardCode ?? ''])}
            onChange={event => {
              const selected = addresses.find(a => JSON.stringify([a.provinceCode, a.wardCode]) === event.target.value)
              form.setValue(`${side}.provinceCode`, selected?.provinceCode ?? '', { shouldDirty: true, shouldValidate: true })
              form.setValue(`${side}.wardCode`, selected?.wardCode ?? '', { shouldDirty: true, shouldValidate: true })
            }}><option value='["",""]'>Chọn khu vực đã xác minh</option>{addresses.map(a => <option key={JSON.stringify([a.provinceCode, a.wardCode])} value={JSON.stringify([a.provinceCode, a.wardCode])}>{a.provinceName} · {a.wardName}</option>)}</Select>
            {(errors[side]?.provinceCode || errors[side]?.wardCode) && <p role="alert">Vui lòng chọn khu vực đã xác minh.</p>}</div>
            : <>{field(`${side}.provinceCode`, 'Mã tỉnh/thành')}{field(`${side}.wardCode`, 'Mã phường/xã')}</>}
        </div></Card>)}</div>
        <p className="text-sm text-muted-foreground">{addresses?.length ? 'Danh mục thử nghiệm chỉ gồm các khu vực đã xác minh, chưa hỗ trợ toàn quốc. Chọn đúng khu vực và nhập địa chỉ chi tiết; khả năng giao hàng do hãng xác nhận khi báo giá.' : 'Nhập mã khu vực đã được xác minh. Danh mục địa chỉ dùng chung đang chờ nhóm tích hợp; chưa hỗ trợ toàn quốc.'}</p>
        <Card><h2 className="mb-4 font-semibold">Kiện hàng</h2><div className="grid gap-3 md:grid-cols-2">
          {field('parcel.description', 'Mô tả hàng hóa', 'text', true)}{field('parcel.weightGrams', 'Trọng lượng (g)', 'number')}
          {field('parcel.lengthCm', 'Dài (cm)', 'number', true)}{field('parcel.widthCm', 'Rộng (cm)', 'number', true)}{field('parcel.heightCm', 'Cao (cm)', 'number', true)}
          {field('parcel.declaredValue', 'Giá trị khai báo (VND)', 'text', true)}{field('codAmount', 'COD (VND)')}
          <div><Label htmlFor="payer">Người trả phí *</Label><Select id="payer" {...form.register('payer')}><option value="SHOP">Người gửi</option><option value="RECEIVER">Người nhận</option></Select>{errors.payer && <p role="alert">{errors.payer.message}</p>}</div>
        </div><h3 className="my-4 font-semibold">Mặt hàng (tùy chọn)</h3><div className="space-y-3">{items.fields.map((item, index) => <div key={item.id} className="grid gap-3 md:grid-cols-5">
          {field(`parcel.items.${index}.name`, 'Tên mặt hàng')}{field(`parcel.items.${index}.quantity`, 'Số lượng', 'number')}
          {field(`parcel.items.${index}.price`, 'Giá (VND)', 'text', true)}{field(`parcel.items.${index}.code`, 'Mã hàng', 'text', true)}
          <Button type="button" variant="outline" onClick={() => items.remove(index)}>Xóa mặt hàng {index + 1}</Button>
        </div>)}</div><Button type="button" variant="outline" className="mt-3" onClick={() => items.append({ name: '', quantity: 1 })}>Thêm mặt hàng</Button></Card>
        <Button type="submit">{pending ? 'Đang xử lý…' : save?.button ?? 'Lấy báo giá mới'}</Button>
      </fieldset>
      {errors.occurrenceId && <p role="alert">{errors.occurrenceId.message}</p>}
    </form>
    {saveMutation.isError && <Alert title="Chưa lưu được thông tin gửi hàng" tone="error" />}
    {mutation.isPending && <Spinner label="Đang lấy báo giá độc lập từ GHN/GHTK" />}
    {mutation.isError && <Alert tone="error" title={mutation.error instanceof ApiError && mutation.error.status === 503 ? 'Hai hãng hiện không khả dụng' : 'Không lấy được báo giá'}>Vui lòng kiểm tra thông tin, phiên đăng nhập hoặc thử lấy báo giá mới.</Alert>}
    {!save && !quote && !mutation.isPending && !mutation.isError && <p>Chưa có báo giá. Nhập thông tin và chọn Lấy báo giá mới.</p>}
    {quote && <section aria-label="So sánh báo giá" className="space-y-4">
      <h2 className="text-xl font-semibold">Kết quả báo giá</h2>
      {changed && <Alert tone="warning" title="Thông tin gửi hàng đã thay đổi">Hãy lấy báo giá mới trước khi chọn dịch vụ.</Alert>}
      {quoteNotices(quote, now, !acceptance && !changed && !!onSelectRate && !mutation.isPending).map(notice => <Alert key={notice.title} tone={notice.tone} title={notice.title}>{notice.message}</Alert>)}
      <div className="flex flex-wrap gap-3">{quote.attempts.map(a => <Badge key={a.carrier}>{a.carrier}: {carrierStatusLabels[a.status]}{a.isMock ? ' · Mock / Demo' : ''}</Badge>)}</div>
      <div className="grid gap-4 lg:grid-cols-2">{quote.rates.map(rate => {
        const selectable = canSelect(rate, now)
        const mock = quote.attempts.some(a => a.carrier === rate.carrier && a.isMock)
        const bookingLimit = acceptanceBookingLimit(rate.carrier, acceptance, env.carrierDemo)
        return <Card key={rate.id}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{rate.carrier} · {rate.serviceName}</h3>{mock && <Badge>Mock / Demo</Badge>}</div>
          <dl className="my-4 grid grid-cols-2 gap-2 text-sm">{[['Phí vận chuyển', formatMoney(rate.shippingFee)], ['Phụ phí', formatMoney(rate.surchargeFee)], ['Phí dịch vụ', formatMoney(rate.serviceFee)], ['Tổng phí', formatMoney(rate.totalFee)], ['Dữ liệu phí', feeStatusLabels[rate.feeDataStatus]],
            ['ETA', rate.etaExpectedAt ? new Date(rate.etaExpectedAt).toLocaleString('vi-VN') : rate.etaMinDays !== null && rate.etaMaxDays !== null ? `${rate.etaMinDays}–${rate.etaMaxDays} ngày` : 'Chưa có dữ liệu ETA'],
            ['Hiệu lực đến', new Date(Math.min(Date.parse(rate.expiresAt ?? rate.quotedAt) + (rate.expiresAt === null ? 900000 : 0), Date.parse(rate.quotedAt) + 900000)).toLocaleString('vi-VN')]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}</dl>
          <p className="mb-3 text-sm">{selectable ? 'Khả dụng' : now >= Math.min(Date.parse(rate.expiresAt ?? rate.quotedAt) + (rate.expiresAt === null ? 900000 : 0), Date.parse(rate.quotedAt) + 900000) ? 'Báo giá hết hạn — hãy lấy báo giá mới' : 'Dịch vụ không khả dụng hoặc thiếu phí cần thiết'}</p>
          {bookingLimit && <p className="mb-3 text-sm" role="note">{bookingLimit}</p>}
          <Button type="button" disabled={!!bookingLimit || !selectable || changed || !onSelectRate || mutation.isPending} onClick={() => {
            if (!bookingLimit && canSelect(rate) && !changed && result) onSelectRate?.({ quoteId: quote.id, rateId: rate.id, rate, input: result.input, isMock: mock, result: quote })
          }}>{bookingLimit ? rate.carrier === 'GHTK' ? 'Chỉ báo giá' : 'Chờ xác minh Sandbox' : 'Chọn dịch vụ'}</Button>
        </Card>
      })}</div>
      {!onSelectRate && <p className="text-sm text-muted-foreground">Chờ tích hợp callback chọn dịch vụ với module Booking.</p>}
    </section>}
  </div>
}
