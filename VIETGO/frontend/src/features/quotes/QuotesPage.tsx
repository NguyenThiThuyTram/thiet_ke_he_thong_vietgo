import { useEffect, useRef, useState } from 'react'
import { useFieldArray, useForm, useWatch, type FieldPath } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Card, Input, Label, Select, Spinner } from '@/components/ui'
import { ApiError } from '@/services/api-client'
import { inputFingerprint, quoteInputSchema, type BookingSelection, type QuoteInput, type QuoteResult } from './schema'
import { useCreateQuote } from './useQuotes'
import { AddressSelector } from './AddressSelector'
import { catalogAddress, useAddressCatalog, type AddressCatalog } from './address-catalog'
import { QuoteComparison } from './QuoteComparison'

const emptyContact = { name: '', phone: '', address: '', provinceCode: '', wardCode: '' }
export function QuotesPage({ initialInput, onSelectRate, onInvalidateSelection, catalog: suppliedCatalog, save }: {
  initialInput?: QuoteInput; onSelectRate?: (selection: BookingSelection) => void; onInvalidateSelection?: () => void;
  catalog?: AddressCatalog; save?: { title: string; button: string; submit(input: QuoteInput): Promise<void> };
}) {
  const form = useForm<QuoteInput>({ resolver: zodResolver(quoteInputSchema), defaultValues: initialInput ?? {
    sender: { ...emptyContact }, receiver: { ...emptyContact }, parcel: { weightGrams: 500, description: '', items: [] }, payer: 'SHOP', codAmount: '0',
  } })
  const items = useFieldArray({ control: form.control, name: 'parcel.items' })
  const currentInput = useWatch({ control: form.control })
  const catalogQuery = useAddressCatalog(suppliedCatalog, currentInput.sender, currentInput.receiver)
  const { catalog } = catalogQuery
  const mutation = useCreateQuote()
  const saveMutation = useMutation({ mutationFn: async (input: QuoteInput) => { await save?.submit(input) } })
  const pending = mutation.isPending || saveMutation.isPending
  const generation = useRef(0)
  const requestRunning = useRef(false)
  const [result, setResult] = useState<{ quote: QuoteResult; input: QuoteInput; requestId: number }>()
  const [invalidatedQuote, setInvalidatedQuote] = useState<number>()
  const [requestedVersion, setRequestedVersion] = useState(0)
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [])
  const errors = form.formState.errors
  const field = (name: FieldPath<QuoteInput>, label: string, type = 'text', optional = false) => {
    const error = form.getFieldState(name, form.formState).error
    return <div key={name} className="min-w-0 space-y-2"><Label htmlFor={name}>{label} {optional ? '(tùy chọn)' : '*'}</Label><Input id={name} type={type}
      step={type === 'number' ? 'any' : undefined} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined}
      {...form.register(name, { setValueAs: (v: unknown) => optional && (v === '' || v == null) ? null : type === 'number' ? Number(v) : v })} />
      {error && <p id={`${name}-error`} className="text-sm text-error-foreground">{error.message}</p>}</div>
  }
  const focusField = (fieldId: string) => {
    const target = document.getElementById(fieldId)
    if (!target) return
    target.closest('details')?.setAttribute('open', '')
    target.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    target.focus({ preventScroll: true })
  }
  const firstInvalidId = (fieldErrors: typeof errors): string | undefined => {
    const order: Array<[unknown, string]> = [
      [fieldErrors.sender?.name, 'sender.name'],
      [fieldErrors.sender?.phone, 'sender.phone'],
      [fieldErrors.sender?.address, 'sender.address'],
      [fieldErrors.sender?.provinceCode, 'sender.province'],
      [fieldErrors.sender?.wardCode, 'sender.ward'],
      [fieldErrors.receiver?.name, 'receiver.name'],
      [fieldErrors.receiver?.phone, 'receiver.phone'],
      [fieldErrors.receiver?.address, 'receiver.address'],
      [fieldErrors.receiver?.provinceCode, 'receiver.province'],
      [fieldErrors.receiver?.wardCode, 'receiver.ward'],
      [fieldErrors.parcel?.weightGrams, 'parcel.weightGrams'],
      [fieldErrors.codAmount, 'codAmount'],
      [fieldErrors.payer, 'payer'],
    ]
    return order.find(([err]) => Boolean(err))?.[1]
  }
  const onInvalidSubmit = (fieldErrors: typeof errors) => {
    const targetId = firstInvalidId(fieldErrors)
    if (targetId) focusField(targetId)
  }
  const submit = async (input: QuoteInput) => {
    if (requestRunning.current) return
    const requestId = ++generation.current
    setRequestedVersion(requestId)
    if (!catalog || catalogQuery.loading || catalogQuery.isError) { form.setError('root', { message: 'Danh mục địa chỉ chưa sẵn sàng.' }); return }
    const missingSide = (['sender', 'receiver'] as const).find(side => {
      const contact = input[side]
      const location = catalogAddress(catalog, contact.provinceCode, contact.wardCode)
      return !catalog.wards.some(w => w.code === location.wardCode && w.provinceCode === location.provinceCode)
    })
    if (missingSide) {
      form.setError('root', { message: 'Vui lòng chọn tỉnh và phường hợp lệ từ danh mục.' })
      focusField(`${missingSide}.province`)
      return
    }
    form.clearErrors('root')
    requestRunning.current = true
    try {
      if (save) await saveMutation.mutateAsync(input)
      else {
        const quote = await mutation.mutateAsync(input)
        if (requestId === generation.current && inputFingerprint(input) === inputFingerprint(form.getValues())) setResult({ quote, input: structuredClone(input), requestId })
      }
    }
    catch (error) {
      if (requestId === generation.current && error instanceof ApiError) {
        const body = error.details as { error?: { details?: { field: string; reason: string }[] } } | undefined
        body?.error?.details?.forEach(detail => {
          if (detail.field.split('.').every(part => !['__proto__', 'prototype', 'constructor'].includes(part))) form.setError(detail.field as FieldPath<QuoteInput>, { message: detail.reason })
        })
      }
    }
    finally { requestRunning.current = false }
  }
  const subscribe = form.subscribe
  useEffect(() => {
    if (!result) return
    const quotedInput = inputFingerprint(result.input)
    return subscribe({ formState: { values: true }, callback: ({ values }) => {
      if (inputFingerprint(values) !== quotedInput) setInvalidatedQuote(result.requestId)
    } })
  }, [result, subscribe])
  const changed = result ? invalidatedQuote === result.requestId || inputFingerprint(currentInput) !== inputFingerprint(result.input) : false
  useEffect(() => { if (changed) onInvalidateSelection?.() }, [changed, onInvalidateSelection])
  const quote = result?.quote
  return <div className="min-w-0 max-w-full space-y-6">
    <div><h1 className="text-2xl font-bold">{save?.title ?? 'So sánh giá vận chuyển'}</h1>
      <p className="text-muted-foreground">{save ? 'Trường * là bắt buộc.' : 'Nhập thông tin gửi hàng, so sánh GHN và GHTK. Trường * là bắt buộc.'}</p></div>
    {catalogQuery.loading && <p role="status">Đang tải danh mục địa chỉ…</p>}
    {catalogQuery.isError && <Alert tone="warning" title="Chưa cập nhật được danh mục">{'Vui lòng tải lại danh mục địa chỉ.'}<Button type="button" variant="outline" onClick={catalogQuery.retry}>Tải lại danh mục</Button></Alert>}
    <form onSubmit={event => { onInvalidateSelection?.(); void form.handleSubmit(submit, onInvalidSubmit)(event) }} className="space-y-5" noValidate>
      <fieldset className="space-y-5">
        {(['sender', 'receiver'] as const).map((side, index) => <Card key={side} className="p-4 sm:p-6"><details open><summary className="cursor-pointer border-b border-border pb-4 text-lg font-semibold">{index + 1}. {side === 'sender' ? 'Người gửi' : 'Người nhận'}<span className="ml-3 inline-block text-sm font-normal text-muted-foreground">{side === 'sender' ? 'Địa chỉ lấy hàng' : 'Địa chỉ giao hàng'}</span></summary>
          <div className="my-5 space-y-5 [&>div]:sm:grid [&>div]:sm:grid-cols-[11rem_minmax(0,1fr)] [&>div]:sm:items-center [&>div]:sm:gap-x-5 [&>div>p]:sm:col-start-2">{field(`${side}.name`, 'Họ tên')}{field(`${side}.phone`, 'Điện thoại', 'tel')}{field(`${side}.address`, 'Địa chỉ chi tiết')}</div>
          {!save && catalog?.environment === 'SANDBOX' && catalog.provinces.some(p => p.model === 'new' && p.code === currentInput[side]?.provinceCode) &&
            <p className="mb-3 text-sm text-muted-foreground">Nếu biết địa giới cũ, bạn có thể ghi thêm “, phường cũ, quận hoặc huyện cũ” cuối địa chỉ chi tiết. Nếu GHN Sandbox lỗi chuyển đổi, VietGo chỉ dùng mã cũ đã xác minh để thử lại báo giá. Địa chỉ đã chọn vẫn được giữ nguyên.</p>}
          <AddressSelector side={side} loading={catalogQuery.busy[side]} onDistrictChange={catalogQuery[side]} catalog={catalog} value={currentInput[side] ?? {}} invalid={!!(errors[side]?.provinceCode || errors[side]?.wardCode)} onChange={location => {
            form.setValue(`${side}.provinceCode`, location.provinceCode, { shouldDirty: true, shouldValidate: true })
            form.setValue(`${side}.wardCode`, location.wardCode, { shouldDirty: true, shouldValidate: true })
          }}/>
        </details></Card>)}
        <Card className="p-4 sm:p-6"><h2 className="mb-5 border-b border-border pb-4 text-lg font-semibold">3. Thông tin hàng gửi</h2><p className="mb-3 text-sm font-medium">Chọn nhanh loại hàng</p><div className="mb-5 flex flex-wrap gap-2">{['Quần áo', 'Giày dép', 'Mỹ phẩm', 'Điện tử', 'Tài liệu', 'Thực phẩm', 'Đồ dễ vỡ', 'Khác'].map(name => <Button key={name} type="button" variant="outline" onClick={() => form.setValue('parcel.description', name, { shouldDirty: true })}>{name}</Button>)}</div><div className="mb-5">{field('parcel.description', 'Mô tả hàng hóa', 'text', true)}</div><div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {field('parcel.weightGrams', 'Trọng lượng (g)', 'number')}
          {field('parcel.lengthCm', 'Dài (cm)', 'number', true)}{field('parcel.widthCm', 'Rộng (cm)', 'number', true)}{field('parcel.heightCm', 'Cao (cm)', 'number', true)}
          {field('parcel.declaredValue', 'Giá trị khai báo (VND)', 'text', true)}{field('codAmount', 'COD (VND)')}
          <div className="space-y-2"><Label htmlFor="payer">Người trả phí *</Label><Select id="payer" {...form.register('payer')}><option value="SHOP">Người gửi</option><option value="RECEIVER">Người nhận</option></Select>{errors.payer && <p role="alert">{errors.payer.message}</p>}</div>
        </div><h3 className="my-4 font-semibold">Mặt hàng (tùy chọn)</h3><div className="space-y-3">{items.fields.map((item, index) => <div key={item.id} className="grid gap-3 md:grid-cols-5">
          {field(`parcel.items.${index}.name`, 'Tên mặt hàng')}{field(`parcel.items.${index}.quantity`, 'Số lượng', 'number')}
          {field(`parcel.items.${index}.price`, 'Giá (VND)', 'text', true)}{field(`parcel.items.${index}.code`, 'Mã hàng', 'text', true)}
          <Button type="button" variant="outline" onClick={() => items.remove(index)}>Xóa mặt hàng {index + 1}</Button>
        </div>)}</div><Button type="button" variant="outline" className="mt-3" onClick={() => items.append({ name: '', quantity: 1 })}>Thêm mặt hàng</Button></Card>
        {firstInvalidId(errors) && (
          <Alert tone="warning" title="Vui lòng nhập đầy đủ các trường bắt buộc (*)">
            Một số thông tin người gửi, người nhận hoặc hàng gửi còn thiếu hoặc chưa hợp lệ.
            <Button type="button" variant="outline" className="ml-3" onClick={() => { const id = firstInvalidId(errors); if (id) focusField(id) }}>
              Quay lại trường còn thiếu
            </Button>
          </Alert>
        )}
        <Button type="submit" disabled={pending || !catalog || catalogQuery.loading || catalogQuery.isError}>{pending ? 'Đang xử lý…' : save?.button ?? 'Lấy báo giá mới'}</Button>
      </fieldset>
      {errors.occurrenceId && <p role="alert">{errors.occurrenceId.message}</p>}
      {errors.root && <p role="alert">{errors.root.message}</p>}
    </form>
    {saveMutation.isError && <Alert title="Chưa lưu được thông tin gửi hàng" tone="error" />}
    {mutation.isPending && <Spinner label="Đang lấy báo giá độc lập từ GHN/GHTK" />}
    {mutation.isError && <Alert tone="error" title={mutation.error instanceof ApiError && mutation.error.status === 503 ? 'Hai hãng hiện không khả dụng' : 'Không lấy được báo giá'}>Vui lòng kiểm tra thông tin, phiên đăng nhập hoặc thử lấy báo giá mới.</Alert>}
    {!save && <QuoteComparison quote={quote} input={result?.input} now={now} pending={mutation.isPending} failed={mutation.isError} changed={changed} outdated={!!result && result.requestId !== requestedVersion} onSelectRate={onSelectRate && (selection => { catalogQuery.remember(); onSelectRate(selection) })}/>}
  </div>
}
